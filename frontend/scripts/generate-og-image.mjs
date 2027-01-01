/**
 * Generates the 1200x630 Open Graph / social preview image from clean vector
 * brand artwork + the bundled Montserrat variable font (no external requests).
 *
 * Run from frontend/:  node scripts/generate-og-image.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fontNormal = fs.readFileSync(path.join(root, "src/app/fonts/Montserrat-Variable-latin.woff2")).toString("base64");
const fontItalic = fs.readFileSync(path.join(root, "src/app/fonts/Montserrat-Italic-Variable-latin.woff2")).toString("base64");
const logoDark = fs.readFileSync(path.join(root, "public/brand/asf-logo-on-dark.svg"), "utf8")
  .replace(/^<\?xml[^>]*>\s*/i, "")
  .replace("<svg ", "<svg class=\"brand-lockup\" ");
const markLight = fs.readFileSync(path.join(root, "public/brand/asf-mark-light.svg"), "utf8")
  .replace(/^<\?xml[^>]*>\s*/i, "")
  .replace(/<svg /, "<svg class=\"hero-mark\" ");

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @font-face { font-family: "Montserrat"; font-style: normal; font-weight: 100 900; src: url(data:font/woff2;base64,${fontNormal}) format("woff2"); }
  @font-face { font-family: "Montserrat"; font-style: italic; font-weight: 100 900; src: url(data:font/woff2;base64,${fontItalic}) format("woff2"); }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body {
    position: relative;
    font-family: "Montserrat", "Segoe UI", sans-serif;
    color: #f8f6ec;
    background:
      radial-gradient(720px 540px at 88% 46%, rgba(201,161,74,0.25), transparent 62%),
      radial-gradient(620px 480px at 4% 100%, rgba(36,80,140,0.55), transparent 70%),
      linear-gradient(135deg, #081c3d 0%, #0f2b5c 52%, #123a70 100%);
  }
  .grid {
    position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(248,246,236,0.045) 1px, transparent 1px),
      linear-gradient(90deg, rgba(248,246,236,0.045) 1px, transparent 1px);
    background-size: 44px 44px;
    mask-image: radial-gradient(circle at 60% 50%, black, transparent 82%);
  }
  .glow {
    position: absolute; right: 105px; top: 130px; width: 360px; height: 360px;
    border-radius: 50%;
    border: 1.5px solid rgba(201,161,74,0.35);
    box-shadow: 0 0 90px rgba(201,161,74,0.18), inset 0 0 70px rgba(201,161,74,0.08);
  }
  .glow::after {
    content: ""; position: absolute; inset: 28px; border-radius: 50%;
    border: 1px dashed rgba(248,246,236,0.15);
  }
  .content { position: absolute; inset: 0; padding: 56px 64px 52px; display: flex; flex-direction: column; }
  .top { display: flex; align-items: flex-start; justify-content: space-between; }
  .brand-lockup { width: 430px; height: auto; display: block; }
  .eyebrow {
    display: inline-flex; align-items: center; gap: 10px; align-self: flex-start;
    margin-top: 84px; padding: 7px 14px; border-radius: 999px;
    border: 1px solid rgba(201,161,74,0.45); background: rgba(201,161,74,0.12);
    color: #e2bc5d; font-size: 14px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase;
  }
  .eyebrow i { width: 8px; height: 8px; border-radius: 50%; background: #e2bc5d; display: block; box-shadow: 0 0 12px #e2bc5d; }
  h1 {
    margin: 22px 0 0; max-width: 720px;
    font-size: 58px; line-height: 1.06; font-weight: 800; letter-spacing: -0.02em;
  }
  h1 em { font-style: normal; color: #e2bc5d; }
  p.sub {
    margin: 20px 0 0; max-width: 650px;
    font-size: 20px; line-height: 1.5; font-weight: 450; color: rgba(248,246,236,0.84);
  }
  .pillars {
    margin-top: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 20px;
    font-size: 13.5px; font-weight: 600; color: #f8f6ec; letter-spacing: 0.01em;
  }
  .pillars span { display: inline-flex; align-items: center; gap: 20px; white-space: nowrap; }
  .pillars span:not(:last-child)::after { content: ""; width: 4px; height: 4px; border-radius: 50%; background: #c9a14a; display: inline-block; }
  .gold-rule { height: 4px; width: 120px; border-radius: 2px; margin-top: 18px;
    background: linear-gradient(90deg, #c9a14a 0%, #e6c369 55%, #a67b25 100%); }
  .hero-mark-wrap { position: absolute; right: 120px; top: 164px; width: 330px; filter: drop-shadow(0 26px 34px rgba(0,0,0,0.35)); }
  .hero-mark { width: 100%; height: auto; display: block; }
  .url {
    position: absolute; right: 64px; bottom: 52px; text-align: right;
    font-size: 14px; font-weight: 600; color: rgba(248,246,236,0.65); letter-spacing: 0.04em;
  }
  .url strong { display: block; color: #e2bc5d; font-size: 16px; letter-spacing: 0.01em; margin-bottom: 2px; }
</style>
</head>
<body>
  <div class="grid"></div>
  <div class="glow"></div>
  <div class="hero-mark-wrap">${markLight}</div>
  <div class="content">
    <div class="top">${logoDark}</div>
    <div class="eyebrow"><i></i> Enterprise Options Strategy Platform</div>
    <h1>Strategy Factory<br/><em>by ALGO IQ</em></h1>
    <p class="sub">Design, validate, compile and prepare algorithmic options strategies for Kuber Alpha — every strategy kept in one Strategy Bank.</p>
    <div>
      <div class="pillars">
        <span>Build Strategies</span>
        <span>Reusable Blocks</span>
        <span>Backtest &amp; Optimise</span>
        <span>Deploy to Execution</span>
        <span>Monitor &amp; Scale</span>
      </div>
      <div class="gold-rule"></div>
    </div>
  </div>
  <div class="url"><strong>Kuber Alpha Readiness</strong>Strategy Bank · Test &amp; Validate · Import</div>
</body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(async () => {
  if (document.fonts?.ready) await document.fonts.ready;
});
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(root, "public/og-image.png"), type: "png" });
fs.copyFileSync(path.join(root, "public/og-image.png"), path.join(root, "public/brand/asf-social-preview.png"));
await browser.close();
console.log("generated public/og-image.png and public/brand/asf-social-preview.png (1200x630)");
