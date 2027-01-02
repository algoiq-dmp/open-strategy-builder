import { test, expect } from "@playwright/test";

/**
 * Sprint 3/4 public-route regression gate.
 * Runs without credentials against the local runtime (or CI baseURL).
 */
const PUBLIC_ROUTES: Array<{ path: string; heading: RegExp; testId?: string }> = [
  { path: "/strategy-factory", heading: /Strategy\s*Factory/i, testId: "marketing-boundary-banner" },
  { path: "/strategy-factory/api", heading: /API Documentation/i, testId: "api-auth-callout" },
  { path: "/strategy-factory/docs", heading: /Documentation/i, testId: "marketing-docs-start" },
  { path: "/strategy-factory/architecture", heading: /Architecture Explorer/i, testId: "architecture-diagram" },
  { path: "/strategy-factory/execution", heading: /Strategy Handover to Kuber Alpha/i, testId: "execution-handover-checklist" },
  { path: "/strategy-factory/testing", heading: /Testing & Validation Hub/i, testId: "testing-hub-links" },
  { path: "/strategy-factory/testing/backtest", heading: /Historical Backtesting Benchmarks/i, testId: "backtest-benchmark-notes" },
  { path: "/strategy-factory/testing/paper-trading", heading: /Validation & Testing Guidance/i, testId: "paper-trading-workflow" },
  { path: "/strategy-factory/testing/uat", heading: /Scenario Testing Checklist/i, testId: "scenario-grid" },
  { path: "/strategy-factory/testing/svl", heading: /Strategy Validation Lab/i, testId: "svl-scope-note" },
  { path: "/strategy-factory/faq", heading: /Frequently Asked Questions/i, testId: "marketing-boundary-banner" },
  { path: "/strategy-factory/troubleshooting", heading: /Troubleshooting Guides/i, testId: "troubleshooting-loading" },
  { path: "/strategy-factory/guidelines", heading: /Strategy Creation Guidelines/i, testId: "guidelines-actions" },
  { path: "/strategy-factory/certification", heading: /Strategy Certification/i, testId: "certification-sticky-progress" },
  { path: "/strategy-factory/certification/reports", heading: /Certification Reports/i, testId: "marketing-boundary-banner" },
  { path: "/about", heading: /About\s*Strategy Factory/i, testId: "about-toc" },
  { path: "/guidelines", heading: /Strategy Builder\s*Guidelines/i, testId: "guidelines-app-toc" },
];

test.describe("Sprint 3 public routes", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`${route.path} renders heading without horizontal overflow`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error).slice(0, 160)));
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(route.path, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(route.heading, { timeout: 15000 });
      if (route.testId) {
        const marker = page.locator(`[data-testid="${route.testId}"]`).first();
        // Troubleshooting loading may resolve quickly; tolerate either the loading or empty/guide state.
        if (route.testId === "troubleshooting-loading") {
          await expect(
            marker.or(page.locator('[data-testid="troubleshooting-empty"]')).or(page.locator('[aria-label="Troubleshooting categories"]')).first(),
          ).toBeVisible({ timeout: 15000 });
        } else {
          await expect(marker).toBeVisible({ timeout: 15000 });
        }
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${route.path} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(2);
      expect(errors, `${route.path} emitted page errors`).toEqual([]);
    });
  }

  test("legacy redirects preserve query strings (unauthenticated target is login redirect)", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/strategy-factory$/);

    await page.goto("/library/components?utm_source=sprint4&foo=bar", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?redirect=.*library%2Fcomponents/);
    const url = new URL(page.url());
    expect(url.searchParams.get("redirect")).toContain("utm_source=sprint4");
    expect(url.searchParams.get("redirect")).toContain("foo=bar");

    await page.goto("/compiler?x=1", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?redirect=.*compiler/);
  });
});
