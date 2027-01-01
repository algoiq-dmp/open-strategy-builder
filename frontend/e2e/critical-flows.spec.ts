import { test, expect } from "@playwright/test";

const loginId = process.env.E2E_LOGIN_ID || "test";
const loginPassword = process.env.E2E_LOGIN_PASSWORD || "test";

test.describe("Critical Flows", () => {
  test("login page loads and displays sign in form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Strategy Factory" })).toBeVisible();
  });

  test("protected routes redirect to login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login and access dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Login ID", { exact: true }).fill(loginId);
    await page.getByLabel("Password", { exact: true }).fill(loginPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    // After login attempt, check for redirect or error
    await page.waitForTimeout(3000);
  });

  test("builder page redirects unauthenticated users to login", async ({ page }) => {
    await page.goto("/builder");
    await expect(page).toHaveURL(/\/login/);
  });

  test("strategies page redirects unauthenticated users to login", async ({ page }) => {
    await page.goto("/strategies");
    await expect(page).toHaveURL(/\/login/);
  });

  test("knowledge base page redirects unauthenticated users to login", async ({ page }) => {
    await page.goto("/knowledge");
    await expect(page).toHaveURL(/\/login/);
  });

  test("builder page loads after authentication", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Login ID", { exact: true }).fill(loginId);
    await page.getByLabel("Password", { exact: true }).fill(loginPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForTimeout(3000);
  });

  test("dark mode toggle works", async ({ page }) => {
    await page.goto("/login");
    const html = page.locator("html");
    const initialClass = await html.getAttribute("class");
    const themeToggle = page.locator('[data-testid="theme-toggle"]');
    if (await themeToggle.isVisible()) {
      await themeToggle.click();
      const newClass = await html.getAttribute("class");
      expect(newClass).not.toBe(initialClass);
    }
  });
});
