import { test, expect } from "@playwright/test";

/**
 * Visual regression for key public screens. Gated behind VISUAL=1 because
 * baselines are platform/font dependent; generate them inside the target CI
 * container (see PHASE5/PHASE4 notes) before enabling it unconditionally.
 */
const enabled = !!process.env.VISUAL;

test.describe("visual regression", () => {
  test.skip(!enabled, "set VISUAL=1 to run visual regression");

  const shots = [
    { path: "/login", name: "login" },
    { path: "/strategy-factory", name: "strategy-factory" },
  ];

  for (const shot of shots) {
    test(`visual: ${shot.name}`, async ({ page }) => {
      await page.goto(shot.path, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1200);
      await expect(page).toHaveScreenshot(`${shot.name}.png`, {
        fullPage: false,
        animations: "disabled",
        maxDiffPixelRatio: 0.05,
      });
    });
  }
});
