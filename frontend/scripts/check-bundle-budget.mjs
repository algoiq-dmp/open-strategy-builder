/**
 * Bundle budget gate.
 *
 * Reads the Next.js app-build manifest, gzips every client chunk, and asserts
 * that no route exceeds its budget. Runs after `next build` in CI.
 *
 *   node scripts/check-bundle-budget.mjs
 *   node scripts/check-bundle-budget.mjs --json
 *
 * Exit code 1 when a budget is exceeded (blocking in CI since Sprint 0).
 * Sprint 4 reduced the largest route /builder from 318.8 kB to 241.5 kB gzip
 * and tightened the blocking budget to 250 kB (performance-budget.json).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const NEXT_DIR = ".next";
const MANIFEST = path.join(NEXT_DIR, "app-build-manifest.json");

const DEFAULT_PAGE_BUDGET_KB = 250; // Sprint 4 calibrated budget (baseline was 318.8 kB / 330 kB)
const BUDGET_CONFIG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "performance-budget.json");
let configBudgetKb = DEFAULT_PAGE_BUDGET_KB;
try {
  const config = JSON.parse(fs.readFileSync(BUDGET_CONFIG_PATH, "utf8"));
  if (Number.isFinite(Number(config.pageBudgetKb))) configBudgetKb = Number(config.pageBudgetKb);
} catch {
  // Config is optional; fall back to the calibrated default.
}
const PAGE_BUDGET_KB = Number(process.env.PAGE_BUDGET_KB || configBudgetKb);

if (!fs.existsSync(MANIFEST)) {
  console.error(`[budget] ${MANIFEST} not found — run \`next build\` first.`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
const pages = manifest.pages || {};

const sizeCache = new Map();
function gzipKb(rel) {
  if (sizeCache.has(rel)) return sizeCache.get(rel);
  const abs = path.join(NEXT_DIR, rel);
  let kb = 0;
  try {
    kb = zlib.gzipSync(fs.readFileSync(abs)).length / 1024;
  } catch {
    kb = 0;
  }
  sizeCache.set(rel, kb);
  return kb;
}

const results = [];
const layouts = [];
for (const [route, files] of Object.entries(pages)) {
  const unique = [...new Set(files.filter((f) => f.endsWith(".js")))];
  const kb = unique.reduce((sum, f) => sum + gzipKb(f), 0);
  const entry = {
    route: route.replace(/\/page$/, "") || "/",
    kb: Math.round(kb * 10) / 10,
    chunks: unique.length,
  };
  if (route.endsWith("/page")) results.push(entry);
  else layouts.push(entry);
}

results.sort((a, b) => b.kb - a.kb);
const largest = results[0] || { kb: 0 };

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify({ largest: largest.kb, pageBudget: PAGE_BUDGET_KB, results, layouts }, null, 2),
  );
} else {
  console.log("Bundle budget (gzip, client JS per route)\n");
  for (const r of results.slice(0, 12)) {
    const flag = r.kb > PAGE_BUDGET_KB ? "  ✗" : "";
    console.log(`  ${r.kb.toFixed(1).padStart(7)} kB  ${r.route}${flag}`);
  }
  const shell = layouts.sort((a, b) => b.kb - a.kb)[0];
  if (shell) {
    console.log(`  ${"—".repeat(42)}`);
    console.log(`  ${shell.kb.toFixed(1).padStart(7)} kB  shared shell (${shell.route})`);
  }
  console.log(`\nBudget: page ≤ ${PAGE_BUDGET_KB} kB (largest: ${largest.kb} kB)`);
}

const over = results.filter((r) => r.kb > PAGE_BUDGET_KB);
if (over.length > 0) {
  console.error(`\n[budget] ${over.length} route(s) exceed ${PAGE_BUDGET_KB} kB:`);
  for (const r of over) console.error(`  - ${r.route}: ${r.kb} kB`);
  process.exit(1);
}

if (!process.argv.includes("--json")) console.log("\n[budget] OK");
