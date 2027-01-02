import { test, expect, type Page } from "@playwright/test";

/**
 * Sprint 5 — Manual Strategy Builder scroll-reduction redesign gate.
 * Requires E2E_LOGIN_ID / E2E_LOGIN_PASSWORD; skips cleanly when not provided.
 */
const loginId = process.env.E2E_LOGIN_ID;
const loginPassword = process.env.E2E_LOGIN_PASSWORD;

async function login(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId || "");
  await page.getByLabel("Password", { exact: true }).fill(loginPassword || "");
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => null),
    page.getByRole("button", { name: /Sign In/i }).click(),
  ]);
  await page.waitForTimeout(600);
}

test.describe("Builder redesign — viewport-first workspace", () => {
  test.skip(!loginId || !loginPassword, "E2E_LOGIN_ID / E2E_LOGIN_PASSWORD not configured");

  test("step 1 uses a compact two-column grid with reduced page scroll and no FAB overlap", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error).slice(0, 160)));
    await page.goto("/builder?new=1", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="builder-step-region"]', { timeout: 20000 });
    await page.waitForTimeout(1200);

    await expect(page.getByTestId("builder-step-indicator")).toHaveText("1/10");
    await expect(page.locator('[data-testid="builder-action-bar"] h1')).toHaveText("Strategy Family");
    const layout = await page.locator(".builder-step-container").first().getAttribute("data-builder-step-layout");
    expect(layout).toBe("grid");

    // In-step intro is hidden because the sticky toolbar carries the step title/help/info.
    const introDisplay = await page.locator(".builder-step-container > :first-child").first().evaluate((el) => getComputedStyle(el).display);
    expect(introDisplay).toBe("none");

    // Select Family and Strategy Details sit side by side.
    const cards = page.locator(".builder-step-card");
    expect(await cards.count()).toBeGreaterThanOrEqual(2);
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    expect(first && second).toBeTruthy();
    expect(Math.abs(first!.y - second!.y)).toBeLessThanOrEqual(4);
    expect(second!.x).toBeGreaterThan(first!.x + first!.width - 4);

    // Vertical scroll is bounded (compact redesign target vs. old long single column).
    const metrics = await page.evaluate(() => {
      const region = document.querySelector('[data-testid="builder-step-region"]');
      const scroll = (region?.closest(".overflow-y-auto") ?? document.querySelector(".overflow-y-auto")) as HTMLElement | null;
      return {
        scrollHeight: scroll?.scrollHeight ?? 0,
        clientHeight: scroll?.clientHeight ?? 0,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(metrics.clientHeight).toBeGreaterThan(500);
    expect(metrics.scrollHeight / metrics.clientHeight).toBeLessThan(1.75);
    expect(metrics.overflowX).toBeLessThanOrEqual(2);

    // The global help FAB is hidden on /builder so it cannot cover the sticky Next/Save nav.
    await expect(page.locator('button[title="Help for this page"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="builder-step-nav"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("saved strategy advances to stack layout (Leg Builder) and focuses the step region", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/builder?id=n20-20-nifty-broken-wing-butterfly", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="builder-step-region"]', { timeout: 20000 });
    await page.waitForTimeout(1400);
    await expect(page.getByTestId("builder-step-indicator")).toHaveText("1/10");

    await page.locator('[data-testid="builder-step-nav"] button', { hasText: "Next" }).click();
    await page.waitForTimeout(900);
    await expect(page.getByTestId("builder-step-indicator")).toHaveText("2/10");
    await expect(page.locator('[data-testid="builder-action-bar"] h1')).toHaveText("Leg Builder");
    const layout = await page.locator(".builder-step-container").first().getAttribute("data-builder-step-layout");
    expect(layout).toBe("stack");
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
    expect(focused).toBe("builder-step-region");
  });

  test("1920×1080 step 1 remains grid with bounded scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    await page.goto("/builder?new=1", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="builder-step-region"]', { timeout: 20000 });
    await page.waitForTimeout(1200);
    const metrics = await page.evaluate(() => {
      const region = document.querySelector('[data-testid="builder-step-region"]');
      const scroll = (region?.closest(".overflow-y-auto") ?? document.querySelector(".overflow-y-auto")) as HTMLElement | null;
      return {
        scrollHeight: scroll?.scrollHeight ?? 0,
        clientHeight: scroll?.clientHeight ?? 0,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        context: Boolean(document.querySelector('[data-testid="builder-context-panel"]')),
      };
    });
    expect(metrics.context).toBe(true);
    expect(metrics.scrollHeight / metrics.clientHeight).toBeLessThan(1.65);
    expect(metrics.overflowX).toBeLessThanOrEqual(2);
  });
});
