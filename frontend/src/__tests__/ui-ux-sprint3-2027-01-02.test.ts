// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { buildRedirectTarget } from "@/lib/redirect-query";

/**
 * UI/UX page-audit Sprint 3 guardrails (2027-01-02).
 * Public marketing surfaces, About, Guidelines, legacy redirects and shared
 * boundary/copy/print helpers.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("UI/UX Sprint 3 public surfaces (2027-01-02)", () => {
  it("shared boundary, copy, print, docs, API, architecture helpers exist", () => {
    expect(read("src/components/strategy-factory/boundary-banner.tsx")).toContain("Gate 4 is not signed");
    expect(read("src/components/strategy-factory/boundary-banner.tsx")).toContain("data-testid=\"marketing-boundary-banner\"");
    expect(read("src/components/strategy-factory/copy-button.tsx")).toContain("export function CopyTextButton");
    expect(read("src/components/strategy-factory/print-button.tsx")).toContain("export function PrintButton");
    expect(read("src/components/strategy-factory/api-reference-explorer.tsx")).toContain("Search API endpoints");
    expect(read("src/components/strategy-factory/docs-explorer.tsx")).toContain("Start here");
    expect(read("src/components/strategy-factory/architecture-explorer.tsx")).toContain("Ownership boundary");
  });

  it("Home & hero: boundary banner, role-aware CTA, reduced motion, title accent, no fake social proof", () => {
    const home = read("src/app/strategy-factory/page.tsx");
    expect(home).toContain("BoundaryBanner");
    expect(home).toContain('id="boundary"');
    expect(home).toContain("Gate 4 remains unsigned");
    expect(home).toContain("Offline Help PDF");
    const hero = read("src/components/strategy-factory/hero-section.tsx");
    expect(hero).toContain("useReducedMotion");
    expect(hero).toContain("prefersReducedMotion");
    expect(hero).toContain("hasAccess(\"trader\")");
    expect(hero).toContain("Review Testing");
    expect(hero).not.toContain("Trusted by 2,000+ traders");
    expect(hero).toContain("Gate 4 is not signed");
    expect(hero).toContain("h-1.5 w-28 rounded-full bg-gradient-to-r");
  });

  it("API, Docs and Architecture marketing pages use interactive explorers with copy/search", () => {
    const api = read("src/app/strategy-factory/api/page.tsx");
    expect(api).toContain("ApiReferenceExplorer");
    expect(api).toContain("BoundaryBanner");
    expect(api).toContain("Swagger is development-only");
    const docs = read("src/app/strategy-factory/docs/page.tsx");
    expect(docs).toContain("DocsExplorer");
    expect(docs).toContain("BoundaryBanner");
    const architecture = read("src/app/strategy-factory/architecture/page.tsx");
    expect(architecture).toContain("ArchitectureExplorer");
    expect(architecture).toContain("BoundaryBanner");
    expect(read("src/components/strategy-factory/architecture-explorer.tsx")).toContain("Last updated");
  });

  it("Execution, Testing hub, Backtest/Paper/UAT pages carry boundary and cross-links", () => {
    const execution = read("src/app/strategy-factory/execution/page.tsx");
    expect(execution).toContain("BoundaryBanner");
    expect(execution).toContain("execution-handover-checklist");
    expect(execution).toContain("Gate 4 status — not signed");
    expect(execution).toContain("Print checklist");
    expect(execution).toContain("/help/Strategy-Factory-Detailed-Help-Guide.pdf");

    const testing = read("src/app/strategy-factory/testing/page.tsx");
    expect(testing).toContain("BoundaryBanner");
    expect(testing).toContain("testing-hub-links");
    expect(testing).toContain("Open live Test &amp; Validate");
    expect(testing).toContain("Kuber Alpha owns paper/live validation");

    const backtest = read("src/app/strategy-factory/testing/backtest/page.tsx");
    expect(backtest).toContain("BoundaryBanner");
    expect(backtest).toContain("deterministic synthetic paths");
    expect(backtest).toContain("backtest-benchmark-notes");
    expect(backtest).toContain("Open in-app Backtest");
    expect(backtest).toContain("Limitations:");

    const paper = read("src/app/strategy-factory/testing/paper-trading/page.tsx");
    expect(paper).toContain("BoundaryBanner");
    expect(paper).toContain("paper-trading-workflow");
    expect(paper).toContain("Risk approver / admin responsibilities");
    expect(paper).toContain("/testing");

    const uat = read("src/app/strategy-factory/testing/uat/page.tsx");
    expect(uat).toContain("BoundaryBanner");
    expect(uat).toContain("CATEGORY_LABELS");
    expect(uat).toContain("Copy checklist");
    expect(uat).toContain("Export CSV");
    expect(uat).toContain("No scenarios match these filters");
    expect(uat).toContain("never approves or activates");
  });

  it("SVL, FAQ and Troubleshooting: search/filters, expand-collapse, retry, no-results, deep links/copy", () => {
    const svl = read("src/app/strategy-factory/testing/svl/page.tsx");
    expect(svl).toContain("Filter SVL test cases");
    expect(svl).toContain("svl-scope-note");
    expect(svl).toContain("Expand module");
    expect(svl).toContain("Collapse all");
    expect(svl).toContain("Print checklist");
    expect(svl).toContain("Retry");
    expect(svl).toContain("No test cases match");

    const faq = read("src/app/strategy-factory/faq/page.tsx");
    expect(faq).toContain("Expand all");
    expect(faq).toContain("Collapse all");
    expect(faq).toContain("categoryCount");
    expect(faq).toContain("Clear FAQ search");
    expect(faq).toContain("faq-empty");
    expect(faq).toContain("faq-${faq.id}");
    expect(faq).toContain("Copy answer");
    expect(faq).toContain("BoundaryBanner");
    expect(faq).toContain("Retry");

    const tr = read("src/app/strategy-factory/troubleshooting/page.tsx");
    expect(tr).toContain("Search troubleshooting guides");
    expect(tr).toContain("Troubleshooting categories");
    expect(tr).toContain("Clear troubleshooting search");
    expect(tr).toContain("troubleshooting-empty");
    expect(tr).toContain("Copy guide");
    expect(tr).toContain("Still blocked? Collect this evidence");
    expect(tr).toContain("Retry");
  });

  it("Marketing Guidelines: sticky TOC, expand/collapse all, copy/print, builder CTA, boundary", () => {
    const src = read("src/app/strategy-factory/guidelines/page.tsx");
    expect(src).toContain("guidelines-actions");
    expect(src).toContain("Expand all");
    expect(src).toContain("Collapse all");
    expect(src).toContain("Copy checklist");
    expect(src).toContain("Print / PDF");
    expect(src).toContain("Guideline sections");
    expect(src).toContain('id="common-mistakes"');
    expect(src).toContain("BoundaryBanner");
    expect(src).toContain("Apply in Builder");
  });

  it("Certification workspace & reports: sticky progress, Gate 4 badge, search/sort, print/copy link, disclaimer", () => {
    const cert = read("src/app/strategy-factory/certification/page.tsx");
    expect(cert).toContain("BoundaryBanner");
    expect(cert).toContain("certification-sticky-progress");
    expect(cert).toContain("certification-gate4-badge");
    expect(cert).toContain("Print / export evidence");
    expect(cert).toContain("Phase ");

    const list = read("src/app/strategy-factory/certification/reports/page.tsx");
    expect(list).toContain("BoundaryBanner");
    expect(list).toContain("Search saved certification reports");
    expect(list).toContain("Sort saved reports");
    expect(list).toContain("reports-empty-filter");
    expect(list).toContain("reports-list");
    expect(list).toContain("No Reports Yet");
    expect(list).toContain("PDF / print");

    const detail = read("src/app/strategy-factory/certification/reports/[name]/page.tsx");
    expect(detail).toContain("report-viewer");
    expect(detail).toContain("report-disclaimer");
    expect(detail).toContain("Copy link");
    expect(detail).toContain("Print / PDF");
    expect(detail).toContain("Report Not Found");
    expect(detail).toContain("Download .md");
  });

  it("About & in-app Guidelines: TOC anchors, print, copy checklist, boundary, docs/FAQ links", () => {
    const about = read("src/app/about/page.tsx");
    expect(about).toContain("BoundaryBanner");
    expect(about).toContain("about-toc");
    expect(about).toContain('id="about-why"');
    expect(about).toContain('id="about-workflow"');
    expect(about).toContain('id="about-architecture"');
    expect(about).toContain('id="about-start"');
    expect(about).toContain("PrintButton");
    expect(about).toContain("Updated 02 Jan 2027");
    expect(about).toContain("/builder?new=1");
    expect(about).toContain("/strategy-factory/troubleshooting");

    const g = read("src/app/guidelines/page.tsx");
    expect(g).toContain("BoundaryBanner");
    expect(g).toContain("guidelines-app-toc");
    expect(g).toContain('id="guidelines-families"');
    expect(g).toContain('id="guidelines-steps"');
    expect(g).toContain('id="guidelines-combos"');
    expect(g).toContain('id="guidelines-practices"');
    expect(g).toContain('id="guidelines-apply"');
    expect(g).toContain("Copy checklist");
    expect(g).toContain("PrintButton");
    expect(g).toContain("/builder?new=1");
    expect(g).toContain("Marketing guidelines");
  });

  it("legacy redirects preserve query params and map library tabs", () => {
    const helper = read("src/lib/redirect-query.ts");
    expect(helper).toContain("buildRedirectTarget");
    expect(buildRedirectTarget("/library", { utm: "x" }, { tab: "components" })).toBe("/library?utm=x&tab=components");
    expect(buildRedirectTarget("/compiler/sessions", { a: ["1", "2"] })).toBe("/compiler/sessions?a=1&a=2");
    expect(buildRedirectTarget("/settings")).toBe("/settings");

    for (const file of [
      "src/app/page.tsx",
      "src/app/compiler/page.tsx",
      "src/app/journal-templates/page.tsx",
      "src/app/library/strategies/page.tsx",
      "src/app/library/components/page.tsx",
      "src/app/library/rules/page.tsx",
    ]) {
      const src = read(file);
      expect(src, file).toContain("buildRedirectTarget");
      expect(src, file).toContain("searchParams");
    }
    expect(read("src/app/library/components/page.tsx")).toContain('tab: "components"');
    expect(read("src/app/library/rules/page.tsx")).toContain('tab: "rules"');
  });
});
