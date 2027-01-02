// Does the sidebar reveal the active item when it is below the fold?
import { chromium } from "playwright";
import { getAdminCredentials } from "./audit-credentials.mjs";

const { username: loginId, password: loginPassword } = getAdminCredentials();
const base = "http://localhost:8030";
const browser = await chromium.launch();
const context = await browser.newContext();
const login = await context.newPage();
await login.goto(`${base}/login`, { waitUntil: "networkidle" });
await login.fill('input[type="text"]', loginId);
await login.fill('input[type="password"]', loginPassword);
await login.click('button[type="submit"]');
await login.waitForURL("**/dashboard", { timeout: 20000 }).catch(() => {});
await login.close();

for (const [route, w, h] of [
  ["/positions", 1024, 768],
  ["/monitoring", 1280, 800],
  ["/docs", 1440, 900],
]) {
  const page = await context.newPage();
  await page.setViewportSize({ width: w, height: h });
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const nav = document.querySelector("aside nav");
    const active = nav?.querySelector('a[aria-current="page"]');
    const navRect = nav?.getBoundingClientRect();
    const aRect = active?.getBoundingClientRect();
    return {
      scrollTop: Math.round(nav?.scrollTop || 0),
      activeLabel: active?.textContent?.trim() || null,
      activeVisible:
        !!(aRect && navRect && aRect.top >= navRect.top && aRect.bottom <= navRect.bottom),
      activeTop: aRect ? Math.round(aRect.top) : null,
      navBottom: navRect ? Math.round(navRect.bottom) : null,
    };
  });
  console.log(`${route} @${w}x${h}: ${JSON.stringify(r)}`);
  await page.screenshot({ path: `../.local-runtime/sidebar-audit/active-${route.replace("/", "")}-${w}.png` });
  await page.close();
}

await browser.close();
