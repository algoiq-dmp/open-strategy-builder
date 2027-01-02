import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Sprint 1 accessibility smoke: axe-core WCAG 2.0/2.1 A + AA scan on the top 10
 * authenticated workspaces in both dark ("Graphite") and light ("Paper") themes.
 *
 * Credentials: E2E_LOGIN_ID / E2E_LOGIN_PASSWORD (CI full-stack job), or a
 * pre-signed local verification cookie via E2E_AUTH_TOKEN. When neither is
 * supplied the suite skips instead of producing a false pass.
 */

const ROUTES = [
  "/dashboard",
  "/strategies",
  "/builder",
  "/testing",
  "/readiness",
  "/connectivity",
  "/settings",
  "/ai-builder",
  "/external-sources",
  "/rule-templates",
];

async function ensureAuthenticated(page: Page) {
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  const token = process.env.E2E_AUTH_TOKEN;
  if (loginId && loginPassword) {
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.getByLabel("Login ID", { exact: true }).fill(loginId);
    await page.getByLabel("Password", { exact: true }).fill(loginPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
    return;
  }
  if (token) {
    const origin = new URL(page.url() || "http://localhost:8030").origin;
    await page.context().addCookies([
      { name: "osf_token", value: token, url: origin, httpOnly: true, sameSite: "Lax" },
    ]);
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main#main", { timeout: 20_000 });
    return;
  }
  test.skip(true, "Set E2E_LOGIN_ID/E2E_LOGIN_PASSWORD (or E2E_AUTH_TOKEN) to run the axe smoke.");
}

async function setTheme(page: Page, theme: "dark" | "light") {
  const isLight = async () =>
    (await page.evaluate(() => document.documentElement.className)).split(/\s+/).includes("light");
  if ((theme === "light") !== (await isLight())) {
    const toggle = page.getByRole("button", { name: "Toggle theme" });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect
      .poll(async () => (await isLight()) === (theme === "light"), { timeout: 5_000 })
      .toBe(true);
  }
}

for (const theme of ["dark", "light"] as const) {
  test(`axe accessibility smoke — top 10 routes (${theme} theme)`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/login", { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await ensureAuthenticated(page);
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main#main", { timeout: 20_000 });
    await setTheme(page, theme);

    const problems: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForSelector("main#main", { timeout: 20_000 }).catch(() => undefined);
      // Allow client data/forms to settle; avoid networkidle because live feeds may stay open.
      await page.waitForTimeout(route === "/builder" || route === "/ai-builder" ? 1200 : 800);
      expect(page.url(), `unexpected redirect for ${route}`).not.toContain("/login?redirect=");

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const violation of results.violations) {
        const targets = violation.nodes
          .slice(0, 5)
          .map((n) => n.target.join(" "))
          .join(" | ");
        problems.push(
          `${route} [${theme}] ${violation.id} (${violation.impact || "unknown"}): ${violation.help} — ${violation.nodes.length} node(s): ${targets}`,
        );
      }
    }
    expect(problems, `axe accessibility violations:\n${problems.join("\n")}`).toEqual([]);
  });
}
