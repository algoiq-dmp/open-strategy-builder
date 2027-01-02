import fs from "node:fs";
import path from "node:path";

const root = "src";
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(e.name)) files.push(p);
  }
})(root);

const map = [
  ["\u00c3\u0192\u00c2\u00a2\u00c2\u20ac\u00c2\u0161\u00c3\u201a\u00c2\u00b7", "\u00b7"],
  ["\u00e2\u201d\u20ac", "\u2500"],
  ["\u00e2\u20ac\u201d", "\u2014"],
  ["\u00e2\u20ac\u201c", "\u2013"],
  ["\u00e2\u20ac\u00a6", "\u2026"],
  ["\u00e2\u20ac\u00a2", "\u2022"],
  ["\u00e2\u0153\u201c", "\u2713"],
  ["\u00e2\u2020\u2019", "\u2192"],
  ["\u00e2\u2020\u2018", "\u2191"],
  ["\u00e2\u2020\u201c", "\u2193"],
  ["\u00e2\u2020\u00b5", "\u21b5"],
  ["\u00e2\u2030\u00a5", "\u2265"],
  ["\u00e2\u2030\u00a4", "\u2264"],
  ["\u00e2\u02c6\u2019", "\u2212"],
  ["\u00c2\u00b7", "\u00b7"],
];

let changedFiles = 0;
let changedTokens = 0;

for (const file of files) {
  let src = fs.readFileSync(file, "utf8");
  const before = src;
  for (const [from, to] of map) {
    if (src.includes(from)) {
      changedTokens += src.split(from).length - 1;
      src = src.split(from).join(to);
    }
  }
  src = src.replace(/\uFFFD/g, "");
  if (src !== before) {
    fs.writeFileSync(file, src);
    changedFiles++;
    console.log(path.relative(root, file));
  }
}

console.log(`\n${changedFiles} files, ${changedTokens} sequences replaced`);
