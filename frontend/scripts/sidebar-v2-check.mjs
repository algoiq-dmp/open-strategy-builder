// Verifies sidebar v2: collapsible groups, portal tooltip, roving focus, badges.
import { chromium } from "playwright";
import { getAdminCredentials } from "./audit-credentials.mjs";

const { username: loginId, password: loginPassword } = getAdminCredentials();
const base = "http://localhost:8030";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();

await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await page.waitForSelector('input[type="text"]');
await page.waitForTimeout(900);
await page.fill('input[type="text"]', loginId);
await page.fill('input[type="password"]', loginPassword);
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 25000 });
await page.waitForSelector("aside nav a");
await page.waitForTimeout(1000);

// 1. Default collapsed groups
const groups = await page.evaluate(() =>
  [...document.querySelectorAll("aside nav button[aria-expanded]")].map((b) => ({
    name: b.textContent.trim(),
    expanded: b.getAttribute("aria-expanded"),
  })),
);
const visibleLinks = await page.evaluate(
  () => [...document.querySelectorAll("aside nav a")].length,
);

// 2. Toggle Monitor open, check persistence
const monitorBtn = await page.$('aside nav button:has-text("Monitor")');
await monitorBtn?.click();
await page.waitForTimeout(300);
const afterToggle = await page.evaluate(
  () => [...document.querySelectorAll("aside nav a")].length,
);
const stored = await page.evaluate(() => localStorage.getItem("osf-sidebar-groups"));

// 3. Badges
const badges = await page.evaluate(() =>
  [...document.querySelectorAll("aside nav a")].map((a) => ({
    label: a.textContent.trim(),
    badge: a.querySelector("span.font-mono")?.textContent ?? null,
  })).filter((x) => x.badge),
);

// 4. Roving focus
await page.focus('aside nav a[href="/dashboard"]');
await page.keyboard.press("ArrowDown");
const focusedAfterArrow = await page.evaluate(() =>
  document.activeElement?.textContent?.trim(),
);

// 5. Portal tooltip when collapsed
await page.click('button[aria-label="Collapse sidebar"]');
await page.waitForTimeout(400);
await page.hover('aside a[href="/dashboard"]');
await page.waitForTimeout(400);
const tooltip = await page.evaluate(() => {
  const t = document.querySelector('[role="tooltip"]');
  return t ? { text: t.textContent, position: getComputedStyle(t).position } : null;
});
await page.screenshot({ path: "../.local-runtime/sidebar-audit/v2-collapsed-hover.png" });

console.log(
  JSON.stringify(
    { groups, visibleLinks, afterToggle, stored, badges, focusedAfterArrow, tooltip },
    null,
    2,
  ),
);
await browser.close();
