// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Sprint 4 guardrails: accessibility focus management, residual audit closure
 * and public-route regression gate wiring.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("UI/UX Sprint 4 accessibility & closure (2027-01-02)", () => {
  it("AppFrame moves focus to main and resets scroll on client-side route changes", () => {
    const src = read("src/components/layout/app-frame.tsx");
    expect(src).toContain("previousPathRef");
    expect(src).toContain("document.getElementById(\"main\")");
    expect(src).toContain("main.focus({ preventScroll: true })");
    expect(src).toContain("window.scrollTo({ top: 0, left: 0, behavior: \"auto\" })");
    expect(src).toContain("window.location.hash");
    expect(src).toContain("if (isChromeless(pathname)) return;");
  });

  it("Builder focuses the active step region on step change and exposes an accessible label", () => {
    const src = read("src/app/builder/page.tsx");
    expect(src).toContain("stepRegionRef");
    expect(src).toContain("lastFocusedStepRef");
    expect(src).toContain("stepRegionRef.current?.focus({ preventScroll: true })");
    expect(src).toContain("tabIndex={-1}");
    expect(src).toContain('data-testid="builder-step-region"');
    expect(src).toContain("aria-label={`Step ${currentStep} of 10:");
  });

  it("Custom headers use PageInfo: strategy dossier and knowledge base", () => {
    const docs = read("src/app/strategies/[id]/docs/page.tsx");
    expect(docs).toContain("import { PageInfo } from \"@/components/layout\"");
    expect(docs).toContain("label=\"About this strategy dossier\"");
    expect(docs).toContain("Read-only dossier of the saved strategy");

    const kb = read("src/app/knowledge/page.tsx");
    expect(kb).toContain("import { PageInfo } from \"@/components/layout\"");
    expect(kb).toContain("label=\"About the knowledge base\"");
    expect(kb).toContain("event.key !== \"/\"");
    expect(kb).toContain("knowledge-search-input");
    expect(read("src/components/knowledge/knowledge-sidebar.tsx")).toContain("id=\"knowledge-search-input\"");
    expect(read("src/components/knowledge/knowledge-sidebar.tsx")).toContain("aria-label=\"Search knowledge entries\"");
  });

  it("Architecture explorer includes an ownership/data-flow diagram with legend", () => {
    const src = read("src/components/strategy-factory/architecture-explorer.tsx");
    expect(src).toContain('data-testid="architecture-diagram"');
    expect(src).toContain("Ownership &amp; data flow");
    expect(src).toContain("Lakshmi · Ganesh · Surya · TalkOptions");
    expect(src).toContain("Validate · activate · run · RMS");
    expect(src).toContain("DDM → Kavach → Kuber Alpha");
    expect(src).toContain("Kavach is monitoring/alerting only");
    expect(src).not.toContain("text-[11px]");
  });

  it("public-route E2E regression gate covers every marketing route and redirects", () => {
    const spec = read("e2e/sprint3-public-routes.spec.ts");
    for (const route of [
      "/strategy-factory",
      "/strategy-factory/api",
      "/strategy-factory/docs",
      "/strategy-factory/architecture",
      "/strategy-factory/execution",
      "/strategy-factory/testing",
      "/strategy-factory/testing/backtest",
      "/strategy-factory/testing/paper-trading",
      "/strategy-factory/testing/uat",
      "/strategy-factory/testing/svl",
      "/strategy-factory/faq",
      "/strategy-factory/troubleshooting",
      "/strategy-factory/guidelines",
      "/strategy-factory/certification",
      "/strategy-factory/certification/reports",
      "/about",
      "/guidelines",
    ]) {
      expect(spec, `E2E spec missing ${route}`).toContain(`path: "${route}"`);
    }
    expect(spec).toContain("scrollWidth - window.innerWidth");
    expect(spec).toContain("legacy redirects preserve query strings");
  });
});
