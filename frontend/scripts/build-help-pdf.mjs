// Builds the Detailed Help Guide HTML + PDF from the live in-app Help Centre data.
// Every page article (including the merged pageHelpDetails working playbooks) is included.
import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const FRONTEND = path.join(ROOT, "frontend");
const require = createRequire(import.meta.url);

const ts = require(path.join(FRONTEND, "node_modules", "typescript"));
const originalTs = require.extensions[".ts"];
require.extensions[".ts"] = (mod, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  mod._compile(output, filename);
};

const helpContent = require(path.join(FRONTEND, "src", "data", "help-content.ts"));
const helpTopics = require(path.join(FRONTEND, "src", "lib", "help-topics.ts"));
const { helpArticles, helpCategories, categoryLabels, categoryIcons } = helpContent;
const { PAGE_HELP_TOPICS, getHelpTopicForPath } = helpTopics;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(raw) {
  let text = escapeHtml(raw);
  // Links [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  // Bold **text**
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // Inline code `code`
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  return text;
}

function renderBody(raw) {
  const lines = String(raw ?? "").split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("## ")) {
      out.push(`<h4>${renderInline(line.slice(3).trim())}</h4>`);
      i++;
      continue;
    }
    if (line.startsWith("- ")) {
      const items = [];
      while (i < lines.length && lines[i].startsWith("- ")) { items.push(lines[i].slice(2)); i++; }
      out.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) { items.push(lines[i].replace(/^\d+\.\s/, "")); i++; }
      out.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</ol>`);
      continue;
    }
    if (line.trim() === "") { i++; continue; }
    out.push(`<p>${renderInline(line)}</p>`);
    i++;
  }
  return out.join("\n");
}

const anchor = (id) => `article-${String(id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;

// Effective per-page help (only app pages/dynamic routes, in a stable route order)
const pageRoutes = Object.keys(PAGE_HELP_TOPICS);
const dynamicRoutes = [
  ["/testing/<id>", "strategy-testing-detail"],
  ["/external-sources/<id>", "external-sources-detail"],
  ["/strategies/<id>/docs", "strategy-details"],
  ["/compiler/sessions/<id>", "compiler-session"],
  ["/docs/<slug>", "docs-article"],
];
const pageIndexRows = [
  ...pageRoutes.map((route) => [route, PAGE_HELP_TOPICS[route]]),
  ...dynamicRoutes,
];

const categoriesOrdered = helpCategories
  .map((cat) => ({
    id: cat,
    label: categoryLabels[cat] || cat,
    icon: categoryIcons[cat] || "",
    articles: helpArticles
      .filter((article) => article.category === cat)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title)),
  }))
  .filter((cat) => cat.articles.length > 0);

const totalSections = helpArticles.reduce((sum, a) => sum + a.sections.length, 0);
const totalChars = helpArticles.reduce(
  (sum, a) => sum + a.sections.reduce((s, sec) => s + sec.heading.length + sec.body.length, 0),
  0,
);
const generatedDate = "01 January 2027";
const versionLabel = "v2027.01";

const tocHtml = categoriesOrdered
  .map(
    (cat) => `
      <div class="toc-category">
        <h3>${escapeHtml(cat.label)} <span class="toc-count">(${cat.articles.length})</span></h3>
        <ul>
          ${cat.articles
            .map(
              (article) =>
                `<li><a href="#${anchor(article.id)}">${escapeHtml(article.title)}</a><span class="toc-id">${escapeHtml(article.id)}</span></li>`,
            )
            .join("\n")}
        </ul>
      </div>`,
  )
  .join("\n");

const articlesHtml = categoriesOrdered
  .map(
    (cat) => `
      <section class="category-section">
        <div class="category-banner">
          <span class="category-icon">${escapeHtml(cat.icon)}</span>
          <div>
            <div class="category-kicker">Help Category</div>
            <h2>${escapeHtml(cat.label)}</h2>
          </div>
          <span class="category-count">${cat.articles.length} article${cat.articles.length === 1 ? "" : "s"}</span>
        </div>
        ${cat.articles
          .map(
            (article) => `
          <article class="help-article" id="${anchor(article.id)}">
            <div class="article-header">
              <span class="article-id">${escapeHtml(article.id)}</span>
              <h3>${escapeHtml(article.title)}</h3>
              ${article.keywords?.length ? `<p class="keywords">Keywords: ${escapeHtml(article.keywords.join(", "))}</p>` : ""}
            </div>
            ${article.sections
              .map((section) => `<div class="help-section"><h4>${escapeHtml(section.heading)}</h4>${renderBody(section.body)}</div>`)
              .join("\n")}
            ${
              article.relatedTopics?.length
                ? `<p class="related"><strong>Related topics:</strong> ${escapeHtml(
                    article.relatedTopics
                      .map((id) => helpContent.getArticleById(id)?.title || id)
                      .join(", "),
                  )}</p>`
                : ""
            }
          </article>`,
          )
          .join("\n")}
      </section>`,
  )
  .join("\n");

const pageIndexHtml = pageIndexRows
  .map(
    ([route, topic]) =>
      `<tr><td><code>${escapeHtml(route)}</code></td><td>${escapeHtml(helpContent.getArticleById(topic)?.title || topic)}</td><td><code>${escapeHtml(topic)}</code></td></tr>`,
  )
  .join("\n");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Strategy Factory — Detailed Help Guide (${versionLabel})</title>
<style>
  @page { size: A4; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Segoe UI", Tahoma, Arial, sans-serif;
    color: #14213d;
    font-size: 10.5pt;
    line-height: 1.5;
    background: #fff;
  }
  a { color: #0f4c81; text-decoration: none; }
  code { font-family: Consolas, "Courier New", monospace; font-size: 9.3pt; background: #eef2f7; padding: 1px 4px; border-radius: 3px; color: #0b2b4a; }
  .cover { height: 257mm; display: flex; flex-direction: column; justify-content: space-between; padding: 10mm 4mm 4mm; page-break-after: always; }
  .cover-top { display: flex; align-items: center; gap: 14px; }
  .brand-mark { width: 56px; height: 56px; border-radius: 14px; background: #0f2b5c; color: #f3c95b; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 22px; letter-spacing: 1px; }
  .brand-name { font-size: 15pt; font-weight: 800; color: #0f2b5c; letter-spacing: 2px; }
  .brand-sub { font-size: 9pt; color: #a67b25; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; }
  .cover h1 { font-size: 34pt; line-height: 1.1; margin: 28mm 0 8px; color: #0f2b5c; }
  .cover .subtitle { font-size: 13pt; color: #374151; max-width: 150mm; }
  .cover .badge-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
  .badge { border: 1px solid #cbd5e1; border-radius: 999px; padding: 4px 10px; font-size: 8.5pt; color: #334155; background: #f8fafc; }
  .cover .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 20px; }
  .stat { border: 1px solid #dbe3ee; border-radius: 8px; padding: 10px; background: #f8fbff; }
  .stat .num { font-size: 18pt; font-weight: 800; color: #0f2b5c; }
  .stat .lbl { font-size: 8pt; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px; }
  .cover-meta { border-top: 2px solid #0f2b5c; padding-top: 10px; display: flex; justify-content: space-between; font-size: 9pt; color: #475569; }
  .page-section { page-break-before: always; }
  .section-title { font-size: 20pt; color: #0f2b5c; margin: 0 0 4px; }
  .section-lead { font-size: 10.5pt; color: #475569; margin: 0 0 16px; }
  .card-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0; }
  .info-card { border: 1px solid #dbe3ee; border-radius: 8px; padding: 10px 12px; background: #fbfdff; }
  .info-card h3 { margin: 0 0 5px; font-size: 10.5pt; color: #0f2b5c; }
  .info-card p, .info-card li { font-size: 9.5pt; color: #334155; }
  .steps-box { border-left: 4px solid #a67b25; background: #fffaf0; padding: 10px 14px; border-radius: 4px; margin: 12px 0; }
  .steps-box h3 { margin: 0 0 4px; font-size: 11pt; color: #0f2b5c; }
  .steps-box p { margin: 4px 0; font-size: 9.8pt; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 9pt; }
  th, td { border: 1px solid #dbe3ee; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #eef4fb; color: #0f2b5c; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.4px; }
  .toc-grid { columns: 2; column-gap: 18px; }
  .toc-category { break-inside: avoid; margin-bottom: 12px; }
  .toc-category h3 { margin: 0 0 4px; font-size: 10.5pt; color: #0f2b5c; border-bottom: 1px solid #dbe3ee; padding-bottom: 2px; }
  .toc-count { color: #64748b; font-weight: 400; font-size: 8.5pt; }
  .toc-category ul { list-style: none; margin: 0; padding: 0; }
  .toc-category li { margin: 2px 0; font-size: 9pt; display: flex; justify-content: space-between; gap: 6px; }
  .toc-id { color: #94a3b8; font-size: 7.5pt; font-family: Consolas, monospace; }
  .category-section { page-break-before: always; }
  .category-banner { display: flex; align-items: center; gap: 10px; border-bottom: 3px solid #0f2b5c; padding-bottom: 8px; margin-bottom: 12px; }
  .category-icon { font-size: 18pt; }
  .category-kicker { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1.4px; color: #a67b25; font-weight: 700; }
  .category-banner h2 { margin: 0; font-size: 20pt; color: #0f2b5c; }
  .category-count { margin-left: auto; font-size: 9pt; color: #64748b; }
  .help-article { border: 1px solid #dbe3ee; border-radius: 8px; padding: 13px 15px; margin-bottom: 14px; background: #fff; break-inside: auto; }
  .article-header { border-bottom: 1px solid #eef2f7; padding-bottom: 7px; margin-bottom: 8px; }
  .article-id { display: inline-block; font-family: Consolas, monospace; font-size: 7.8pt; color: #64748b; background: #f1f5f9; border-radius: 3px; padding: 1px 5px; margin-bottom: 3px; }
  .article-header h3 { margin: 0; font-size: 15pt; color: #0f2b5c; }
  .keywords { margin: 4px 0 0; font-size: 8pt; color: #64748b; }
  .help-section { margin: 9px 0 10px; }
  .help-section h4 { margin: 0 0 3px; font-size: 10.5pt; color: #123b6d; }
  .help-section p { margin: 3px 0 5px; font-size: 9.6pt; color: #1f2937; }
  .help-section ul, .help-section ol { margin: 3px 0 5px; padding-left: 18px; }
  .help-section li { margin: 2px 0; font-size: 9.6pt; color: #1f2937; }
  .related { margin: 8px 0 0; padding-top: 6px; border-top: 1px dashed #dbe3ee; font-size: 8.5pt; color: #64748b; }
  .callout { border: 1px solid #f1d18a; background: #fffaf0; border-radius: 8px; padding: 10px 12px; margin: 12px 0; font-size: 9.5pt; }
  .callout strong { color: #854d0e; }
  .small { font-size: 8.5pt; color: #64748b; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
</style>
</head>
<body>
  <section class="cover">
    <div>
      <div class="cover-top">
        <div class="brand-mark">SF</div>
        <div>
          <div class="brand-name">ALGO STRATEGY FACTORY</div>
          <div class="brand-sub">Detailed Help Guide &amp; Working Manual</div>
        </div>
      </div>
      <h1>Detailed Help<br/>Guide</h1>
      <p class="subtitle">Page-by-page working instructions for every Strategy Factory screen, including approvals, testing, readiness, backtesting, external sources, connectivity and troubleshooting.</p>
      <div class="badge-row">
        <span class="badge">${helpArticles.length} help articles</span>
        <span class="badge">${helpCategories.length} categories</span>
        <span class="badge">${pageIndexRows.length} page/detail routes</span>
        <span class="badge">${totalSections} detailed sections</span>
      </div>
      <div class="stats">
        <div class="stat"><div class="num">${helpArticles.length}</div><div class="lbl">Help files</div></div>
        <div class="stat"><div class="num">${pageRoutes.length}</div><div class="lbl">Primary pages</div></div>
        <div class="stat"><div class="num">${dynamicRoutes.length}</div><div class="lbl">Detail surfaces</div></div>
        <div class="stat"><div class="num">${Math.round(totalChars / 1000)}k</div><div class="lbl">Characters of guidance</div></div>
      </div>
    </div>
    <div class="cover-meta">
      <span>Version ${versionLabel} · ${generatedDate}</span>
      <span>Strategy Factory · Stage 2 boundary: build, test, approve, publish; Kuber Alpha owns execution; Gate 4 remains separate.</span>
    </div>
  </section>

  <section class="page-section">
    <h2 class="section-title">How to use this guide</h2>
    <p class="section-lead">This PDF is generated from the same Help Centre content shown in the application. Open the in-app Help Centre with the floating <strong>?</strong> button, the <strong>?</strong> icon next to a page title, or Profile menu → Help for this page. Every page also links to this PDF from the Help panel and the Documentation hub.</p>
    <div class="card-grid">
      <div class="info-card">
        <h3>Find help for a page</h3>
        <p>Use the <strong>Page Help Index</strong> on the next page to find the exact route and article id. Each page article contains an overview plus a <strong>Working … step by step</strong> playbook and a troubleshooting/permissions section.</p>
      </div>
      <div class="info-card">
        <h3>Working sequence</h3>
        <p><strong>Build</strong> in Builder/AI/External → <strong>Save</strong> as DRAFT → <strong>Test &amp; Validate</strong> (76 tests, reports, screenshots) → <strong>Morning Check</strong> with fresh market tick → <strong>Approvals</strong> (Developer → independent QA → PAPER → fresh daily PASS → optional manual admin LIVE) → <strong>Kuber Alpha Readiness</strong> (queue/retry sync) → published for Kuber Alpha.</p>
      </div>
      <div class="info-card">
        <h3>Approval Centre (current UI)</h3>
        <p>On <code>/testing</code>, the <strong>Approval Centre — Pending &amp; Given</strong> section shows Pending / Approval given / All tabs, summary counts, Dev/QA/PAPER/LIVE chips, blockers, per-row actions and bulk give-approval buttons. Clicking records approval via API and shows <strong>“Approval given ✓”</strong> with refresh. QA requires a different account; PAPER/LIVE need a fresh daily tick; LIVE is manual admin-only.</p>
      </div>
      <div class="info-card">
        <h3>Governance boundary</h3>
        <p>Passing tests/approvals and a high readiness score do not authorize live trading by themselves. <strong>Gate 4 remains separate and unsigned</strong>. Strategy Factory must not activate/deploy strategies or submit broker orders; Kuber Alpha owns runtime execution, positions and orders.</p>
      </div>
    </div>
    <div class="steps-box">
      <h3>Core checks before requesting approval</h3>
      <p>1. Latest ALL-scope test run matches the current config hash and passes with no failures/critical override.</p>
      <p>2. Daily morning health check passes 20/20 with connected market data and a fresh tick (≤5 seconds) in the IST weekday session window.</p>
      <p>3. Developer sign-off and independent QA use different accounts; no open critical/high bugs or emergency stop.</p>
      <p>4. PAPER approval is recorded before LIVE approval; live approval is a deliberate manual admin action after PAPER validation.</p>
    </div>
    <h3 style="color:#0f2b5c;margin:18px 0 6px;">Page Help Index (app routes → help article)</h3>
    <table>
      <thead><tr><th style="width:26%">Route</th><th>Help article</th><th style="width:22%">Topic id</th></tr></thead>
      <tbody>${pageIndexHtml}</tbody>
    </table>
    <p class="small">Public marketing routes under /strategy-factory own their own documentation and are intentionally separate from the in-app Help Centre. Application routes listed here are generated from the live help-topics map.</p>
  </section>

  <section class="page-section">
    <h2 class="section-title">Table of Contents</h2>
    <p class="section-lead">${helpArticles.length} detailed help files across ${helpCategories.length} categories. Every article below includes all sections plus the page working playbook appended for mapped pages.</p>
    <div class="toc-grid">${tocHtml}</div>
  </section>

  <main>${articlesHtml}</main>
</body>
</html>`;

const docsDir = path.join(ROOT, "docs");
const publicHelpDir = path.join(FRONTEND, "public", "help");
fs.mkdirSync(docsDir, { recursive: true });
fs.mkdirSync(publicHelpDir, { recursive: true });
const htmlPath = path.join(docsDir, "Strategy-Factory-Detailed-Help-Guide-2027.html");
const pdfDocsPath = path.join(docsDir, "Strategy-Factory-Detailed-Help-Guide-2027.pdf");
const pdfPublicPath = path.join(publicHelpDir, "Strategy-Factory-Detailed-Help-Guide.pdf");
fs.writeFileSync(htmlPath, html, "utf8");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
await page.emulateMedia({ media: "print" });
await page.waitForTimeout(300);
const pdf = await page.pdf({
  path: pdfDocsPath,
  format: "A4",
  printBackground: true,
  displayHeaderFooter: true,
  margin: { top: "16mm", bottom: "18mm", left: "14mm", right: "14mm" },
  headerTemplate: `
    <div style="font-family:'Segoe UI',sans-serif;font-size:7px;color:#6b7280;width:100%;padding:0 14mm;display:flex;justify-content:space-between;">
      <span><b style="color:#0f2b5c;">ALGO STRATEGY FACTORY</b> <span style="color:#a67b25;">by ALGO IQ</span></span>
      <span>Detailed Help Guide &amp; Working Manual · ${versionLabel}</span>
    </div>`,
  footerTemplate: `
    <div style="font-family:'Segoe UI',sans-serif;font-size:7px;color:#6b7280;width:100%;padding:0 14mm;display:flex;justify-content:space-between;">
      <span>${generatedDate} · Generated from the in-app Help Centre (${helpArticles.length} articles)</span>
      <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
    </div>`,
});
await browser.close();
fs.copyFileSync(pdfDocsPath, pdfPublicPath);
const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
console.log(JSON.stringify({
  htmlPath,
  pdfDocsPath,
  pdfPublicPath,
  articles: helpArticles.length,
  categories: helpCategories.length,
  sections: totalSections,
  bytes: pdf.length,
  pages,
}, null, 2));
