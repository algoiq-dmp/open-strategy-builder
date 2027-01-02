#!/usr/bin/env node
/**
 * Exports the Algo IQ universal connectivity documentation to static MD + PDF files.
 *
 * Source: compiled Strategy Factory connectivity catalog + stored registries
 * (default backend/.data/connectivity, override CONNECTIVITY_DATA_DIR).
 * Output: docs/connectivity/ (overview, engines/<id>.md|.pdf, screeners/<id>.md|.pdf)
 *
 * Only implemented endpoints from the live catalog are documented. Secrets are
 * never read or printed by this script (key references are masked views).
 */
const fs = require('fs');
const path = require('path');

const backendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(backendRoot, '..');
const dist = path.join(backendRoot, 'dist', 'modules', 'connectivity');

if (!fs.existsSync(path.join(dist, 'connectivity-documentation.service.js'))) {
  console.error('Compiled connectivity module not found. Run "npm run build" in backend first.');
  process.exit(1);
}

const { ConnectivityStore } = require(path.join(dist, 'connectivity.store.js'));
const { ConnectivityDocumentationService } = require(path.join(dist, 'connectivity-documentation.service.js'));
const { CONNECTIVITY_COMPONENTS } = require(path.join(dist, 'connectivity.types.js'));
const { CredentialVaultService } = require(path.join(backendRoot, 'dist', 'modules', 'external-source', 'credential-vault.service.js'));

if (!process.env.CONNECTIVITY_DATA_DIR) {
  process.env.CONNECTIVITY_DATA_DIR = path.join(backendRoot, '.data', 'connectivity');
}

const store = new ConnectivityStore(new CredentialVaultService());
const docs = new ConnectivityDocumentationService(store);
const outRoot = path.join(repoRoot, 'docs', 'connectivity');
const enginesDir = path.join(outRoot, 'engines');
const screenersDir = path.join(outRoot, 'screeners');
fs.mkdirSync(enginesDir, { recursive: true });
fs.mkdirSync(screenersDir, { recursive: true });

function writeBoth(dir, baseName, title, markdown) {
  fs.writeFileSync(path.join(dir, `${baseName}.md`), markdown, 'utf8');
  const pdf = docs.buildPdf(title, markdown);
  fs.writeFileSync(path.join(dir, `${baseName}.pdf`), pdf);
  return { md: path.join(dir, `${baseName}.md`), pdf: path.join(dir, `${baseName}.pdf`), bytes: Buffer.byteLength(markdown), pdfBytes: pdf.length };
}

const summary = { generatedAtUtc: new Date().toISOString(), baseUrl: process.env.PUBLIC_BASE_URL || 'http://127.0.0.1:8031', engines: [], screeners: [], overview: null };

const overviewMd = docs.generateOverviewMarkdown();
summary.overview = writeBoth(outRoot, 'overview', 'Algo IQ Connectivity - Strategy Factory', overviewMd);

for (const component of CONNECTIVITY_COMPONENTS) {
  const md = docs.generateEngineMarkdown(component.id);
  const files = writeBoth(enginesDir, component.id, `Algo IQ Connectivity - ${component.name}`, md);
  summary.engines.push({ id: component.id, name: component.name, ...files });
}

for (const screener of store.screeners || []) {
  const md = docs.generateScreenerMarkdown(screener.screenerId);
  const files = writeBoth(screenersDir, screener.screenerId, `Algo IQ Connectivity - Screener ${screener.screenerId}`, md);
  summary.screeners.push({ screenerId: screener.screenerId, name: screener.name, ...files });
}

// Generic Screener Master API guide (always exported; per-Screener live guides are
// generated above when screeners exist in the registry and via the live API/UI).
const screenerGuidePath = path.join(outRoot, 'SCREENER_MASTER_API_GUIDE.md');
if (fs.existsSync(screenerGuidePath)) {
  const guideMd = fs.readFileSync(screenerGuidePath, 'utf8');
  const guidePdf = docs.buildPdf('Algo IQ Screener Connectivity & Master API Key Guide', guideMd);
  const guidePdfPath = path.join(outRoot, 'SCREENER_MASTER_API_GUIDE.pdf');
  fs.writeFileSync(guidePdfPath, guidePdf);
  summary.screenerGuide = { md: screenerGuidePath, pdf: guidePdfPath, bytes: Buffer.byteLength(guideMd), pdfBytes: guidePdf.length };
}

fs.writeFileSync(path.join(outRoot, 'manifest.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log(`Exported connectivity docs: ${summary.engines.length} engines, ${summary.screeners.length} screeners, overview -> ${outRoot}`);
