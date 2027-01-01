import { test, expect, type Page } from "@playwright/test";

/**
 * Sprint 4 — perceived latency & realtime push checks.
 * Covers lazy-loaded static datasets, shared React Query cache reuse, and the
 * SSE market stream pausing while the tab is hidden.
 */

const WEB_BASE = process.env.E2E_BASE_URL || "http://localhost:8030";

async function ensureAdmin(page: Page) {
  const token = process.env.E2E_AUTH_TOKEN;
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  if (token) {
    await page.context().addCookies([
      { name: "osf_token", value: token, url: WEB_BASE, httpOnly: true, sameSite: "Lax" },
    ]);
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main#main", { timeout: 20_000 });
    return;
  }
  if (!loginId || !loginPassword) {
    test.skip(true, "Set E2E_LOGIN_ID/E2E_LOGIN_PASSWORD (or E2E_AUTH_TOKEN) to run app checks.");
  }
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId!);
  await page.getByLabel("Password", { exact: true }).fill(loginPassword!);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

test.describe("Sprint 4 perceived latency & realtime push", () => {
  test("large public datasets are fetched on demand and render", async ({ page }) => {
    const dataResponses: number[] = [];
    page.on("response", (res) => {
      if (res.url().includes("/data/")) dataResponses.push(res.status());
    });
    await page.goto("/strategy-factory/testing/svl", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("ET-001").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Single-leg entry at market open").first()).toBeVisible();
    expect(dataResponses.length).toBeGreaterThanOrEqual(1);
    expect(dataResponses.every((status) => status === 200)).toBe(true);

    await page.goto("/strategy-factory/troubleshooting", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Backtest Results Do Not Match Live Performance").first()).toBeVisible({ timeout: 20_000 });

    await page.goto("/strategy-factory/faq", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText("How does the AI Strategy Builder create strategies from natural language descriptions?").first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("dashboard reuses the shared strategies query on Strategy Bank and drops the stats request", async ({ page }) => {
    test.setTimeout(90_000);
    await ensureAdmin(page);
    const requests: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/strategies")) requests.push(new URL(req.url()).pathname);
    });
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main#main", { timeout: 20_000 });
    await expect(page.getByText("Strategies in bank")).toBeVisible();
    await page.waitForTimeout(1200);
    expect(requests).not.toContain("/api/strategies/stats");
    const strategyListCalls = requests.filter((p) => p === "/api/strategies").length;
    expect(strategyListCalls).toBeGreaterThanOrEqual(1);

    await page.getByRole("link", { name: /Strategy Bank/i }).first().click();
    await page.waitForURL(/\/strategies/, { timeout: 20_000 });
    await page.waitForSelector("main#main", { timeout: 20_000 });
    await page.waitForTimeout(900);
    const afterNavListCalls = requests.filter((p) => p === "/api/strategies").length;
    // Shared query cache serves Strategy Bank within staleTime: no extra list fetch.
    expect(afterNavListCalls).toBe(strategyListCalls);
  });

  test("connectivity live stream uses SSE push and pauses while hidden", async ({ page }) => {
    test.setTimeout(90_000);
    await ensureAdmin(page);
    await page.goto("/connectivity", { waitUntil: "domcontentloaded" });
    const panel = page.locator('[data-testid="market-live-stream"]');
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => panel.getAttribute("data-transport"), { timeout: 15_000 })
      .toBe("sse");
    await expect.poll(async () => Number(await panel.getAttribute("data-frames-received")), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);

    await page.evaluate(() => {
      (window as any).__sprint4Visibility = "hidden";
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (window as any).__sprint4Visibility,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect
      .poll(async () => panel.getAttribute("data-transport"), { timeout: 5_000 })
      .toBe("paused");

    await page.evaluate(() => {
      (window as any).__sprint4Visibility = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect
      .poll(async () => panel.getAttribute("data-transport"), { timeout: 10_000 })
      .toBe("sse");
  });
});
