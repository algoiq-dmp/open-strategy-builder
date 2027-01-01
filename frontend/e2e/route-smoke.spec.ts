import { test, expect } from "@playwright/test";

/**
 * Route smoke: every documented route must respond without a 5xx.
 * Protected routes redirect to /login when unauthenticated (still < 500),
 * so this test is safe to run without seeded credentials.
 */
const ROUTES = [
  "/",
  "/login",
  "/dashboard",
  "/builder",
  "/ai-builder",
  "/strategies",
  "/readiness",
  "/strategies/demo-short-straddle/docs",
  "/external-sources",
  "/external-sources/demo-source",
  "/rule-templates",
  "/compare",
  "/connectivity",
  "/templates",
  "/library",
  "/library/strategies",
  "/library/components",
  "/library/rules",
  "/knowledge",
  "/compiler",
  "/compiler/sessions",
  "/compiler/sessions/demo-session",
  "/backtest",
  "/testing",
  "/testing/demo-strategy",
  "/import",
  "/adjustments",
  "/versions",
  "/settings",
  "/admin",
  "/admin/users",
  "/admin/roles",
  "/docs",
  "/docs/builder-overview",
  "/journal-templates",
  "/about",
  "/guidelines",
  "/strategy-factory",
  "/strategy-factory/api",
  "/strategy-factory/architecture",
  "/strategy-factory/docs",
  "/strategy-factory/execution",
  "/strategy-factory/faq",
  "/strategy-factory/guidelines",
  "/strategy-factory/troubleshooting",
  "/strategy-factory/testing",
  "/strategy-factory/testing/backtest",
  "/strategy-factory/testing/paper-trading",
  "/strategy-factory/testing/svl",
  "/strategy-factory/testing/uat",
  "/strategy-factory/certification",
  "/strategy-factory/certification/reports",
  "/strategy-factory/certification/reports/sample",
  "/this-page-does-not-exist",
];

test("all documented routes respond without 5xx", async ({ page }) => {
  test.setTimeout(180000);
  const failures: string[] = [];
  for (const route of ROUTES) {
    const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => null);
    const status = response?.status() ?? 0;
    if (status >= 500 || status === 0) failures.push(`${route} -> ${status}`);
  }
  expect(failures, `Routes with 5xx/no response:\n${failures.join("\n")}`).toEqual([]);
});
