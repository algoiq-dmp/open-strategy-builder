import { chromium } from "@playwright/test";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const out = "C:/Users/DARSHAN/AppData/Local/Temp/opencode";

for (const [name, url] of [
  ["login", "http://localhost:8030/login"],
  ["marketing", "http://localhost:8030/strategy-factory"],
  ["about", "http://localhost:8030/about"],
]) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => ({
    title: document.title,
    logos: document.querySelectorAll("[data-brand-logo]").length,
    polygons: document.querySelectorAll("polygon").length,
    text: document.body.innerText.slice(0, 180).replace(/\n+/g, " | "),
  }));
  console.log(name, JSON.stringify(info));
  await page.screenshot({ path: `${out}/logo-${name}.png` });
}
await browser.close();
