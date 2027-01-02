#!/usr/bin/env node
/**
 * Sprint 4 — generate lazy static JSON datasets served from /public/data.
 *
 * Large client-side static datasets (knowledge seed, SVL case catalog,
 * troubleshooting guides, FAQs) used to be statically imported into route
 * bundles. They are generated here as JSON and fetched on demand by
 * `src/lib/static-data.ts`, which removes tens of kB of gzip JS from the
 * initial route payload while keeping the TypeScript source files as the
 * single authoring source for tests.
 *
 * Run: node scripts/generate-static-data.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "public", "data");

function loadTsExports(relativeFile) {
  const file = path.join(root, relativeFile);
  const source = fs.readFileSync(file, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: file,
  });
  const module = { exports: {} };
  const localRequire = (id) => {
    if (id === "./svl-types") return {};
    throw new Error(`Unexpected runtime import ${id} in ${relativeFile}`);
  };
  // eslint-disable-next-line no-new-func
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", transpiled.outputText);
  fn(module.exports, localRequire, module, file, path.dirname(file));
  return module.exports;
}

function writeJson(name, value) {
  const file = path.join(outDir, name);
  fs.writeFileSync(file, JSON.stringify(value) + "\n", "utf8");
  const size = fs.statSync(file).size;
  console.log(`[static-data] wrote public/data/${name} (${(size / 1024).toFixed(1)} KiB)`);
}

fs.mkdirSync(outDir, { recursive: true });

const knowledge = loadTsExports("src/data/knowledge-seed.ts");
writeJson("knowledge-seed.json", { entries: knowledge.knowledgeSeedData });

const svl = loadTsExports("src/data/strategy-factory/svl-test-cases.ts");
writeJson("svl-test-cases.json", { modules: svl.svlModules, testCases: svl.svlTestCases });

const troubleshooting = loadTsExports("src/data/strategy-factory/troubleshooting.ts");
writeJson("troubleshooting-guides.json", { guides: troubleshooting.troubleshootingGuides });

const faqs = loadTsExports("src/data/strategy-factory/faqs.ts");
writeJson("faqs.json", { faqs: faqs.faqs });
