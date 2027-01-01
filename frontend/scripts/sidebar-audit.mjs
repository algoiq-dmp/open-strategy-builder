// Sidebar audit: screenshots + scroll/visibility/contrast metrics.
// Usage: node scripts/sidebar-audit.mjs
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { getAdminCredentials } from "./audit-credentials.mjs";

const { username: loginId, password: loginPassword } = getAdminCredentials();
const base = "http://localhost:8030";
const out = path.resolve("../.local-runtime/sidebar-audit");
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext();
const login = await context.newPage();
await login.goto(`${base}/login`, { waitUntil: "networkidle" });
await login.fill('input[type="text"]', loginId);
await login.fill('input[type="password"]', loginPassword);
await login.click('button[type="submit"]');
await login.waitForURL("**/dashboard", { timeout: 20000 }).catch(() => {});
await login.close();

const sizes = [
  { w: 1440, h: 900, name: "1440x900" },
  { w: 1280, h: 800, name: "1280x800" },
  { w: 1024, h: 768, name: "1024x768" },
  { w: 480, h: 860, name: "480x860" },
];

for (const size of sizes) {
  const page = await context.newPage();
  await page.setViewportSize({ width: size.w, height: size.h });
  await page.goto(base + "/dashboard", { waitUntil: "networkidle" });
  await page.waitForTimeout(700);

  // Ensure expanded on desktop
  if (size.w >= 768) {
    const expanded = await page.evaluate(() =>
      document.querySelector("aside")?.getBoundingClientRect().width >= 200,
    );
    if (!expanded) {
      await page.click('button[aria-label="Expand navigation"]').catch(() => {});
      await page.waitForTimeout(400);
    }
  }

  const metrics = await page.evaluate(() => {
    const aside = document.querySelector("aside");
    const nav = aside?.querySelector("nav");
    const items = nav ? [...nav.querySelectorAll("a")] : [];
    const navRect = nav?.getBoundingClientRect();
    const visible = items.filter((a) => {
      const r = a.getBoundingClientRect();
      return navRect && r.top >= navRect.top - 1 && r.bottom <= navRect.bottom + 1;
    });
    const labels = [...(nav?.querySelectorAll("button[aria-expanded]") || [])].map((b) => b.textContent.trim());
    const style = (el) => (el ? getComputedStyle(el) : null);
    const groupLabel = nav?.querySelector("p");
    const firstLink = items[0];
    const active = nav?.querySelector('a[aria-current="page"]');
    return {
      asideWidth: Math.round(aside?.getBoundingClientRect().width || 0),
      navHeight: Math.round(navRect?.height || 0),
      navScrollHeight: nav?.scrollHeight || 0,
      itemCount: items.length,
      visibleItems: visible.length,
      groups: labels,
      groupLabelSize: groupLabel ? style(groupLabel).fontSize : null,
      itemFontSize: firstLink ? style(firstLink).fontSize : null,
      itemHeight: firstLink ? Math.round(firstLink.getBoundingClientRect().height) : null,
      activeBg: active ? style(active).backgroundColor : null,
      asideBg: style(aside)?.backgroundColor,
      footerHeight: Math.round(
        aside?.lastElementChild?.getBoundingClientRect().height || 0,
      ),
    };
  });

  console.log(`\n${size.name}  ${JSON.stringify(metrics)}`);
  await page.screenshot({ path: path.join(out, `expanded-${size.name}.png`) });

  if (size.w >= 768) {
    await page.click('button[aria-label="Collapse navigation"]').catch(() => {});
    await page.waitForTimeout(350);
    const collapsed = await page.evaluate(() => {
      const aside = document.querySelector("aside");
      return {
        width: Math.round(aside?.getBoundingClientRect().width || 0),
        transition: getComputedStyle(aside).transitionProperty,
      };
    });
    console.log(`collapsed: ${JSON.stringify(collapsed)}`);
    await page.screenshot({ path: path.join(out, `collapsed-${size.name}.png`) });
    await page.click('button[aria-label="Expand navigation"]').catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.close();
}

await browser.close();
console.log(`\nScreenshots: ${out}`);
