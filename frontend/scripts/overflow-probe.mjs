// Diagnostic: list elements that extend beyond the viewport at a given width.
// Usage: node scripts/overflow-probe.mjs <route> <width>
import { chromium } from "playwright";
import { getAdminCredentials } from "./audit-credentials.mjs";

const { username: loginId, password: loginPassword } = getAdminCredentials();
const route = process.argv[2] || "/strategies";
const width = Number(process.argv[3] || 480);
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

const page = await context.newPage();
await page.setViewportSize({ width, height: 860 });
await page.goto(base + route, { waitUntil: "networkidle" });
await page.waitForTimeout(800);

const offenders = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.right > window.innerWidth + 1) {
      const style = getComputedStyle(el);
      if (style.position === "fixed" && style.transform !== "none") continue;
      out.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || "").toString().slice(0, 90),
        right: Math.round(r.right),
        width: Math.round(r.width),
        text: (el.textContent || "").trim().slice(0, 40),
      });
    }
  }
  return out.slice(0, 12);
});

console.log(JSON.stringify(offenders, null, 2));
await browser.close();
