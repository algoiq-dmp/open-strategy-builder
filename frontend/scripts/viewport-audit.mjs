// One-off responsive audit: screenshots + horizontal-overflow probe at
// small breakpoints. Usage: node scripts/viewport-audit.mjs [baseUrl]
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { getAdminCredentials } from "./audit-credentials.mjs";

const { username: loginId, password: loginPassword } = getAdminCredentials();
const base = process.argv[2] || "http://localhost:8030";
const outDir = path.resolve("../.local-runtime/viewport");
fs.mkdirSync(outDir, { recursive: true });

const routes = ["/dashboard", "/strategies", "/builder", "/positions", "/settings", "/live"];
const viewports = [
  { name: "480", width: 480, height: 860 },
  { name: "768", width: 768, height: 1024 },
];

const browser = await chromium.launch();
const context = await browser.newContext();

// Sign in once, reuse the session.
const login = await context.newPage();
await login.goto(`${base}/login`, { waitUntil: "networkidle" });
await login.fill('input[type="text"]', loginId);
await login.fill('input[type="password"]', loginPassword);
await login.click('button[type="submit"]');
await login.waitForURL("**/dashboard", { timeout: 20000 }).catch(() => {});
await login.close();

let failures = 0;
for (const vp of viewports) {
  const page = await context.newPage();
  await page.setViewportSize({ width: vp.width, height: vp.height });
  for (const route of routes) {
    await page.goto(base + route, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(600);
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const overflow = metrics.scrollWidth - metrics.innerWidth;
    if (overflow > 2) {
      failures++;
      console.log(`  ✗ ${vp.name}px ${route}: horizontal overflow ${overflow}px`);
    } else {
      console.log(`  ✓ ${vp.name}px ${route}`);
    }
    await page.screenshot({
      path: path.join(outDir, `${vp.name}${route.replace(/\//g, "_") || "_root"}.png`),
      fullPage: false,
    });
  }
  await page.close();
}

await browser.close();
console.log(`\n${failures === 0 ? "No horizontal overflow detected." : `${failures} overflow issue(s).`} Screenshots: ${outDir}`);
process.exit(failures === 0 ? 0 : 1);
