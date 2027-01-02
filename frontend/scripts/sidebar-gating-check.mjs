// Deterministic role-gating check: waits for the form, hydration and the nav.
import { chromium } from "playwright";
import { getAdminCredentials, getTraderCredentials } from "./audit-credentials.mjs";

const adminCredentials = getAdminCredentials();
const traderCredentials = getTraderCredentials();
const base = "http://localhost:8030";
const browser = await chromium.launch();

async function loginAs(user, pass) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.waitForSelector('input[type="text"]');
  await page.waitForTimeout(900); // let the client form hydrate
  await page.fill('input[type="text"]', user);
  await page.fill('input[type="password"]', pass);
  const [resp] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/auth/login"), { timeout: 20000 }).catch(() => null),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForURL("**/dashboard", { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const state = await page.evaluate(() => {
    const links = [...document.querySelectorAll("aside nav a")].map((a) => a.textContent.trim());
    return {
      url: location.href,
      linkCount: links.length,
      hasAdmin: links.some((l) => /Administration/.test(l)),
      hasSettings: links.some((l) => /^Settings$/.test(l)),
      loginError: document.body.innerText.match(/Invalid|failed|error/i)?.[0] || null,
    };
  });
  state.loginStatus = resp ? resp.status() : "no-response";
  await ctx.close();
  return state;
}

// ── Filter behaviour (admin) ──
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.waitForSelector('input[type="text"]');
  await page.waitForTimeout(900);
  await page.fill('input[type="text"]', adminCredentials.username);
  await page.fill('input[type="password"]', adminCredentials.password);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 25000 }).catch(() => {});
  await page.waitForSelector("aside nav a");
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("/");
  await page.waitForTimeout(250);
  const focused = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-label") === "Filter navigation",
  );
  await page.keyboard.type("risk");
  await page.waitForTimeout(350);
  const filtered = await page.evaluate(() =>
    [...document.querySelectorAll("aside nav a")].map((a) => a.textContent.trim()),
  );
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  console.log("filter :", JSON.stringify({ focused, filtered, url: page.url() }));
  await ctx.close();
}

console.log("admin  :", JSON.stringify(await loginAs(adminCredentials.username, adminCredentials.password)));
await new Promise((r) => setTimeout(r, 1500));
console.log("trader :", JSON.stringify(await loginAs(traderCredentials.username, traderCredentials.password)));

await browser.close();
