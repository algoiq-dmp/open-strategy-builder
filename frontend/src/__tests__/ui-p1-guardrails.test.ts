// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * P1 workspace guardrails (1920×1080 high-visibility pages).
 * Locks in the command-deck dashboard, fluid KPI strips, full-viewport tables,
 * 3-zone workbenches and the Builder context workspace.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("P1 UI workspace guardrails", () => {
  it("globals.css defines fluid KPI strips and workbench grids", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".kpi-strip");
    expect(css).toContain("repeat(auto-fit, minmax(190px, 1fr))");
    expect(css).toContain(".kpi-tile__value");
    expect(css).toContain(".workbench-grid");
    expect(css).toMatch(/\.workbench-grid\s*\{\s*grid-template-columns:\s*260px minmax\(0, 1fr\) 360px;/);
    expect(css).toMatch(/\.workbench-grid--ai[\s\S]*grid-template-columns:\s*280px minmax\(0, 1fr\) minmax\(440px, 480px\);/);
    expect(css).toContain(".workbench-grid--fill");
  });

  it("Dashboard is a full-width command deck with 4 primary KPI tiles and a 12-col body", () => {
    const src = read("src/app/dashboard/page.tsx");
    expect(src).toContain('data-testid="dashboard-deck"');
    expect(src).toContain('data-testid="dashboard-kpi-strip"');
    const tiles = src.match(/data-testid="dashboard-kpi-tile"/g) ?? [];
    expect(tiles.length).toBe(4);
    expect(src).toContain('data-testid="dashboard-bank-panel"');
    expect(src).toContain('data-testid="dashboard-readiness-panel"');
    expect(src).toContain("xl:grid-cols-12");
    expect(src).toContain("xl:col-span-7 2xl:col-span-8");
    expect(src).toContain("xl:col-span-5 2xl:col-span-4");
    expect(src).toContain('data-testid="bank-preview-row"');
    expect(src).toMatch(/BANK_PREVIEW_LIMIT\s*=\s*12/);
    expect(src).toContain("sm:grid-cols-[minmax(0,1fr)_64px_128px_96px_56px]");
    expect(src).toContain('data-testid="dashboard-workflow-strip"');
    // Workflow strip comes after the main deck, not before it.
    expect(src.indexOf('data-testid="dashboard-bank-panel"')).toBeLessThan(
      src.indexOf('data-testid="dashboard-workflow-strip"'),
    );
  });

  it("DataTable supports viewport-height scroll, sticky first column and persisted density", () => {
    const src = read("src/components/ui/data-table.tsx");
    expect(src).toContain("fillViewport");
    expect(src).toContain("stickyFirstColumn");
    expect(src).toContain("rowClassName");
    expect(src).toContain("max(420px, calc(100dvh - 330px))");
    expect(src).toContain('data-testid="table-density-toggle"');
    expect(src).toContain("Compact rows");
    expect(src).toContain("Comfortable rows");
    expect(src).toContain("rowDensity");
  });

  it("KPI strips are fluid and tables fill the viewport on high-visibility pages", () => {
    const readiness = read("src/app/readiness/page.tsx");
    expect(readiness).toContain('className="kpi-strip"');
    expect((readiness.match(/data-testid="readiness-kpi-tile"/g) ?? []).length).toBe(6);
    expect(readiness).toContain('data-table-scroll="viewport"');
    expect(readiness).toContain("sticky top-0");

    const testingPage = read("src/app/testing/page.tsx");
    expect(testingPage).toContain("kpi-strip kpi-strip--dense");
    expect(testingPage).toContain('data-testid="testing-kpi-strip"');
    expect(testingPage).toContain('data-table-scroll="viewport"');
    expect(testingPage).toContain("sticky top-0");

    const sources = read("src/app/external-sources/page.tsx");
    expect(sources).toContain('data-testid="sources-kpi-strip"');
    expect(sources).toContain("fillViewport");
    expect(sources).toContain("stickyFirstColumn");

    const rules = read("src/app/rule-templates/page.tsx");
    expect(rules).toContain('data-testid="rule-templates-workbench"');
    expect(rules).toContain('data-zone="rail"');
    expect(rules).toContain('data-zone="main"');
    expect(rules).toContain('data-zone="context"');
    expect(rules).toContain("fillViewport");
    expect(rules).toContain("stickyFirstColumn");
    expect(rules).toContain("rowClassName");
  });

  it("AI Builder uses a 3-zone full-height workbench", () => {
    const src = read("src/app/ai-builder/page.tsx");
    expect(src).toContain("workbench-grid workbench-grid--ai workbench-grid--fill");
    expect(src).toContain('data-testid="ai-builder-workbench"');
    expect(src).toContain('data-testid="ai-builder-sessions-zone"');
    expect(src).toContain('data-testid="ai-builder-chat-zone"');
    expect(src).toContain('data-testid="ai-builder-preview-zone"');
    expect(src).not.toContain("xl:max-h-[calc(100dvh-260px)]");
    expect(src).toContain("overflow-y-auto pr-1");
    expect(src).toContain("2xl:h-[calc(100dvh-var(--header-h)-2*var(--content-py))]");
  });

  it("Builder workspace adds the context panel, sticky action bar and widened 2xl steps", () => {
    const page = read("src/app/builder/page.tsx");
    expect(page).toContain("BuilderContextPanel");
    expect(page).toContain('data-testid="builder-action-bar"');
    expect(page).toContain('data-testid="builder-step-nav"');
    expect(page).toContain("sticky top-0 z-[var(--z-sticky)]");
    expect(page).toContain("sticky bottom-0 z-[var(--z-sticky)]");
    const panel = read("src/components/builder/builder-context-panel.tsx");
    expect(panel).toContain('data-testid="builder-context-panel"');
    expect(panel).toContain("w-[360px]");
    expect(panel).toContain("hidden");
    expect(panel).toContain("2xl:block");
    expect(panel).toContain("buildBuilderSummary");
    expect(panel).toContain("Test &amp; Validate");
    // Sprint 5 Builder redesign: full-width stack and 2-column grid step
    // layouts replace the old single-column max-width constraint.
    const stepsDir = path.resolve(root, "src/components/builder/steps");
    const stepFiles = fs.readdirSync(stepsDir).filter((f) => f.endsWith(".tsx"));
    const redesigned = stepFiles.filter((f) =>
      /<StepContainer layout="(grid|stack)"/.test(fs.readFileSync(path.join(stepsDir, f), "utf8")),
    );
    expect(redesigned.length).toBeGreaterThanOrEqual(10);
    const stepContainer = read("src/components/builder/step-container.tsx");
    expect(stepContainer).toContain('layout?: "grid" | "stack"');
    expect(stepContainer).toContain("xl:grid-cols-2");
    expect(stepContainer).toContain("builder-step-card");
  });
});
