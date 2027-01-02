// Renders docs/strategy-builder-guide.html to an A4 PDF with page numbers.
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const htmlPath = path.resolve("../docs/strategy-builder-guide.html");
const outPath = path.resolve("../docs/Strategy-Builder-Understanding-Guide-v1.0.pdf");

if (!fs.existsSync(htmlPath)) {
  console.error("HTML source not found:", htmlPath);
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
await page.emulateMedia({ media: "print" });
await page.waitForTimeout(400);

const pdf = await page.pdf({
  path: outPath,
  format: "A4",
  printBackground: true,
  displayHeaderFooter: true,
  margin: { top: "16mm", bottom: "18mm", left: "15mm", right: "15mm" },
  headerTemplate: `
    <div style="font-family:'Montserrat','Segoe UI',sans-serif;font-size:7px;color:#6b7280;width:100%;padding:0 15mm;display:flex;justify-content:space-between;">
      <span><b style="color:#0f2b5c;">ALGO STRATEGY FACTORY</b> <span style="color:#a67b25;">by ALGO IQ</span></span>
      <span>Strategy Builder — Understanding Guide</span>
    </div>`,
  footerTemplate: `
    <div style="font-family:'Montserrat','Segoe UI',sans-serif;font-size:7px;color:#6b7280;width:100%;padding:0 15mm;display:flex;justify-content:space-between;">
      <span>v1.0 · 14 December 2026 · review copy</span>
      <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
    </div>`,
});

await browser.close();

const sizeKb = Math.round(pdf.length / 1024);
const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
console.log(`PDF written: ${outPath}`);
console.log(`size: ${sizeKb} KB · pages: ${pages}`);
