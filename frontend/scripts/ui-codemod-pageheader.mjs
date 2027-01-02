// One-off codemod: normalise page title blocks onto <PageHeader />.
// Run with `node scripts/ui-codemod-pageheader.mjs --dry` to preview.
import fs from "node:fs";
import path from "node:path";

const root = "src/app";
const dry = process.argv.includes("--dry");
const skip = [
  "strategy-factory", "about", "guidelines", "login", "not-found",
  "docs/[slug]", "strategies/[id]", "dashboard/page.tsx",
];

const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.name === "page.tsx") files.push(p);
  }
})(root);

const blockRe =
  /<h1 className="([^"]*)">([^<{]+)<\/h1>\s*(?:<p className="([^"]*)">([^<{]+)<\/p>)?/;

let changed = 0;
const skipped = [];

for (const file of files) {
  const rel = file.split(path.sep).join("/");
  if (skip.some((s) => rel.includes(s))) continue;

  let src = fs.readFileSync(file, "utf8");
  const m = src.match(blockRe);
  if (!m) { skipped.push(rel); continue; }

  const [, h1Class, title, pClass, subtitle] = m;
  if (!/font-(bold|semibold)/.test(h1Class)) { skipped.push(rel); continue; }

  const props = [`title="${title.trim()}"`];
  if (subtitle && /muted-foreground/.test(pClass || "")) {
    props.push(`subtitle="${subtitle.trim()}"`);
  }
  props.push('className="pb-0"');
  const replacement = `<PageHeader ${props.join(" ")} />`;

  src = src.replace(blockRe, replacement);

  // Drop the now-duplicated breadcrumb row (topbar shows it).
  src = src.replace(/^\s*<Breadcrumb items=\{[^\n]*\}\s*\/>\s*\n/gm, "");

  // Remove Breadcrumb from the ui barrel import if unused.
  if (!/<Breadcrumb[\s>]/.test(src)) {
    src = src.replace(/(\{[^}]*?)\bBreadcrumb,\s*/s, "$1");
  }

  // Add the import once.
  if (!src.includes('from "@/components/layout"')) {
    // insert after the final import statement
    const lastImport = src.lastIndexOf("\nimport ");
    const lineEnd = src.indexOf("\n", src.indexOf(";", lastImport));
    src =
      src.slice(0, lineEnd + 1) +
      'import { PageHeader } from "@/components/layout";\n' +
      src.slice(lineEnd + 1);
  }

  if (!dry) fs.writeFileSync(file, src);
  changed++;
  console.log(`${dry ? "[dry] " : ""}${rel}: ${replacement.replace(/\s+/g, " ").slice(0, 90)}`);
}

console.log(`\n${changed} files rewritten, ${skipped.length} skipped`);
if (skipped.length) console.log("skipped:\n  " + skipped.join("\n  "));
