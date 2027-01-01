import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

/**
 * P0 layout verification at 1920×1080.
 *
 * Verifies the full-page workspace contract in a real browser at the target
 * desktop size:
 *  - no horizontal overflow on any screen;
 *  - every in-shell page container fills the main content area;
 *  - pages are anchored to the viewport height (no empty band below);
 *  - no visible text renders below the 12px floor;
 *  - operational pages that previously capped themselves (dashboard, readiness,
 *    settings, admin) use the available width.
 *
 * Authenticated checks require E2E_LOGIN_ID / E2E_LOGIN_PASSWORD. Public checks
 * run unconditionally. Screenshots are written to test-results/p0-1920/.
 */

const OUT_DIR = path.resolve(process.cwd(), "test-results", "p0-1920");

const PUBLIC_ROUTES = [
  "/login",
  "/about",
  "/guidelines",
  "/strategy-factory",
  "/strategy-factory/api",
  "/strategy-factory/architecture",
  "/strategy-factory/certification",
  "/strategy-factory/certification/reports",
  "/strategy-factory/certification/reports/sample",
  "/strategy-factory/docs",
  "/strategy-factory/execution",
  "/strategy-factory/faq",
  "/strategy-factory/guidelines",
  "/strategy-factory/testing",
  "/strategy-factory/testing/backtest",
  "/strategy-factory/testing/paper-trading",
  "/strategy-factory/testing/svl",
  "/strategy-factory/testing/uat",
  "/strategy-factory/troubleshooting",
];

const APP_ROUTES = [
  "/dashboard",
  "/strategies",
  "/readiness",
  "/settings",
  "/admin",
  "/admin/users",
  "/admin/roles",
  "/external-sources",
  "/external-sources/demo-source",
  "/rule-templates",
  "/ai-builder",
  "/builder",
  "/knowledge",
  "/docs",
  "/docs/builder-overview",
  "/compiler",
  "/compiler/sessions",
  "/compiler/sessions/demo-session",
  "/testing",
  "/testing/demo-strategy",
  "/backtest",
  "/versions",
  "/templates",
  "/adjustments",
  "/import",
  "/compare",
  "/connectivity",
  "/strategies/demo-short-straddle/docs",
  "/library",
  "/library/strategies",
  "/library/components",
  "/library/rules",
  "/journal-templates",
];

/** Long-form reading pages intentionally use the `prose` container (max-w-3xl). */
const PROSE_ROUTES = ["/docs/builder-overview", "/compiler"];

const FULL_WIDTH_ROUTES = ["/dashboard", "/readiness", "/settings", "/admin/users", "/admin/roles"];

function slugFor(route: string): string {
  return route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "root";
}

async function login(page: Page) {
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  if (!loginId || !loginPassword) {
    throw new Error("E2E_LOGIN_ID / E2E_LOGIN_PASSWORD are required for authenticated 1920×1080 checks");
  }
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId);
  await page.getByLabel("Password", { exact: true }).fill(loginPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

async function waitForShell(page: Page, route: string) {
  try {
    await page.waitForSelector('[data-page-container], main#main', { timeout: 20_000 });
  } catch {
    // Public pages may not render the shell; assertions below still run.
  }
  // Let data fetches/layout settle briefly without waiting on live sockets.
  await page.waitForTimeout(900);
  expect(page.url(), `unexpected redirect for ${route}`).not.toContain("/login?redirect=");
}

interface LayoutMetrics {
  overflowX: number;
  containerRatio: number | null;
  containerBottom: number | null;
  viewportHeight: number;
  smallText: string[];
}

async function measure(page: Page): Promise<LayoutMetrics> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;

    const main = document.querySelector<HTMLElement>("main#main");
    const container = main?.querySelector<HTMLElement>("[data-page-container]") ?? null;
    let containerRatio: number | null = null;
    let containerBottom: number | null = null;
    if (main && container) {
      const cs = getComputedStyle(main);
      const contentW =
        main.getBoundingClientRect().width -
        parseFloat(cs.paddingLeft || "0") -
        parseFloat(cs.paddingRight || "0");
      const rect = container.getBoundingClientRect();
      containerRatio = contentW > 0 ? rect.width / contentW : null;
      containerBottom = rect.bottom;
    }

    const smallText: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    let node: Node | null = walker.nextNode();
    while (node) {
      const text = (node.textContent || "").trim();
      if (text.length >= 2 && node.parentElement && !seen.has(node.parentElement)) {
        const el = node.parentElement;
        seen.add(el);
        const tag = el.tagName.toLowerCase();
        const isDecorative = Boolean(
          el.closest('[role="img"], [aria-hidden="true"], svg'),
        );
        if (!isDecorative && !["script", "style", "noscript", "svg", "path"].includes(tag)) {
          const cs = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const visible =
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            parseFloat(cs.opacity || "1") > 0 &&
            rect.width > 0 &&
            rect.height > 0;
          const size = parseFloat(cs.fontSize);
          if (visible && Number.isFinite(size) && size < 12) {
            const snippet = text.slice(0, 48);
            smallText.push(`${size.toFixed(2)}px <${tag}> "${snippet}"`);
          }
        }
      }
      node = walker.nextNode();
    }

    return { overflowX, containerRatio, containerBottom, viewportHeight: vh, smallText };
  });
}

test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

test.describe("P0 layout at 1920×1080 — public", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`public layout: ${route}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(700);
      const metrics = await measure(page);
      await page.screenshot({ path: path.join(OUT_DIR, `${slugFor(route)}.png`) });
      expect(metrics.overflowX, `horizontal overflow on ${route}: ${metrics.overflowX}px`).toBeLessThanOrEqual(1);
      expect(metrics.smallText, `text below 12px on ${route}:\n${metrics.smallText.join("\n")}`).toEqual([]);
    });
  }
});

test.describe("P0 layout at 1920×1080 — application", () => {
  test("signed-in pages fill the 1920×1080 workspace", async ({ page }) => {
    test.setTimeout(480_000);
    await login(page);

    const problems: string[] = [];
    const fullWidthProblems: string[] = [];

    for (const route of APP_ROUTES) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
      const status = response?.status() ?? 0;
      if (status >= 500 || status === 0) {
        problems.push(`${route}: HTTP ${status}`);
        continue;
      }
      await waitForShell(page, route);
      const metrics = await measure(page);

      if (metrics.overflowX > 1) {
        problems.push(`${route}: horizontal overflow ${metrics.overflowX}px`);
      }
      if (
        metrics.containerRatio !== null &&
        metrics.containerRatio < 0.98 &&
        !PROSE_ROUTES.includes(route)
      ) {
        problems.push(`${route}: page container only uses ${(metrics.containerRatio * 100).toFixed(1)}% of main width`);
      }
      if (metrics.containerBottom !== null && metrics.containerBottom < metrics.viewportHeight - 2) {
        problems.push(
          `${route}: page stops at ${metrics.containerBottom.toFixed(0)}px of ${metrics.viewportHeight}px viewport height`,
        );
      }
      if (metrics.smallText.length > 0) {
        problems.push(`${route}: ${metrics.smallText.length} text node(s) below 12px — ${metrics.smallText.slice(0, 4).join("; ")}`);
      }

      if (FULL_WIDTH_ROUTES.includes(route)) {
        const contentRatio = await page.evaluate(() => {
          const container = document.querySelector<HTMLElement>("[data-page-container]");
          if (!container) return null;
          const cs = getComputedStyle(container);
          const innerW =
            container.getBoundingClientRect().width -
            parseFloat(cs.paddingLeft || "0") -
            parseFloat(cs.paddingRight || "0");
          const child = container.firstElementChild as HTMLElement | null;
          if (!child || innerW <= 0) return null;
          return child.getBoundingClientRect().width / innerW;
        });
        if (contentRatio !== null && contentRatio < 0.95) {
          fullWidthProblems.push(`${route}: content uses ${(contentRatio * 100).toFixed(1)}% of container`);
        }
      }

      if (["/dashboard", "/readiness", "/settings", "/admin/users", "/connectivity", "/ai-builder", "/builder", "/knowledge"].includes(route)) {
        await page.screenshot({ path: path.join(OUT_DIR, `${slugFor(route)}.png`) });
      }
    }

    expect(problems, `1920×1080 layout problems:\n${problems.join("\n")}`).toEqual([]);
    expect(fullWidthProblems, `Width caps still present:\n${fullWidthProblems.join("\n")}`).toEqual([]);
  });
});
