// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Sprint 5 — Manual Strategy Builder scroll-reduction redesign guardrails.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("Builder redesign — viewport-first workspace (2027-01-02)", () => {
  it("StepContainer supports compact grid/stack layouts with two columns on xl+", () => {
    const src = read("src/components/builder/step-container.tsx");
    expect(src).toContain('layout?: "grid" | "stack"');
    expect(src).toContain("builder-step-container");
    expect(src).toContain("grid grid-cols-1 items-start gap-3 xl:grid-cols-2");
    expect(src).toContain("flex flex-col gap-3");
    expect(src).toContain("builder-step-card min-w-0");
    expect(src).toContain("data-builder-step-layout={layout}");
  });

  it("all ten steps use the redesigned layout and hide duplicate in-step continue footers", () => {
    const stepsDir = path.resolve(root, "src/components/builder/steps");
    const files = fs.readdirSync(stepsDir).filter((f) => f.endsWith(".tsx"));
    expect(files).toHaveLength(10);
    for (const file of files) {
      const src = fs.readFileSync(path.join(stepsDir, file), "utf8");
      expect(src, `${file} should use StepContainer layout`).toMatch(/<StepContainer layout="(grid|stack)"/);
      expect(src, `${file} should not use old max-width single-column wrapper`).not.toMatch(/StepContainer className="space-y-6 max-w/);
    }
    const hiddenFooters = files.filter((file) =>
      fs.readFileSync(path.join(stepsDir, file), "utf8").includes('className="hidden items-center justify-between"'),
    );
    expect(hiddenFooters.length).toBeGreaterThanOrEqual(6);
    expect(read("src/components/builder/steps/leg-builder-step.tsx")).toContain('<StepContainer layout="stack">');
    expect(read("src/components/builder/steps/adjustments-step.tsx")).toContain('<StepContainer layout="stack">');
  });

  it("wide/dense step cards span both columns (eligibility, re-hedge, custom journal fields, warning/compile, governance)", () => {
    expect(read("src/components/builder/steps/family-step.tsx")).toContain("<MarketEligibilitySection />");
    expect(read("src/components/builder/steps/family-step.tsx")).toContain('className="xl:col-span-2"');
    expect(read("src/components/builder/steps/hedge-step.tsx")).toContain("Re-hedge Rules");
    expect(read("src/components/builder/steps/hedge-step.tsx")).toContain('className="xl:col-span-2"');
    expect(read("src/components/builder/steps/journal-step.tsx")).toContain("Custom Journal Fields");
    expect(read("src/components/builder/steps/journal-step.tsx")).toContain('className="xl:col-span-2"');
    expect(read("src/components/builder/steps/outputs-step.tsx")).toContain('className="xl:col-span-2"');
    expect(read("src/components/builder/steps/exit-step.tsx")).toContain('<Card className="xl:col-span-2">');
    const risk = read("src/components/builder/steps/risk-rules-step.tsx");
    expect(risk).toContain('<div className="xl:col-span-2">');
    expect(risk).toContain('className="xl:col-span-2"');
    expect(read("src/components/builder/steps/entry-rules-step.tsx")).toContain('className="xl:col-span-2"');
  });

  it("builder shell shows a compact sticky step header, hides repeated step intro in workspace, and compacts card padding", () => {
    const page = read("src/app/builder/page.tsx");
    expect(page).toContain("builderStyles.stepRegion");
    expect(page).toContain("builder-redesign.module.css");
    expect(page).toContain('data-testid="builder-step-indicator"');
    expect(page).toContain("{currentStep}/10");
    expect(page).toContain("STEP_HELP_TOPICS");
    expect(page).toContain('label="About this step"');
    expect(page).toContain("max-h-32 items-start gap-2 overflow-y-auto");

    const css = read("src/components/builder/builder-redesign.module.css");
    expect(css).toContain(".stepRegion :global(.p-6)");
    expect(css).toContain("padding: 0.75rem");
    expect(css).toContain(".stepRegion :global(.builder-step-container) > :first-child");
    expect(css).toContain("display: none");
    expect(css).toContain(".stepRegion :global(.builder-step-card)");
  });

  it("floating help FAB no longer overlaps sticky builder navigation; family cards are compact", () => {
    const help = read("src/components/help/help-button.tsx");
    expect(help).toContain('(pathname ?? "") === "/builder"');
    expect(help).toContain("keep the");
    expect(help).toContain("sticky bottom navigation");

    const family = read("src/components/builder/steps/family-step.tsx");
    expect(family).toContain("rounded-lg border p-2.5 text-left");
    expect(family).toContain("line-clamp-2 text-meta leading-4");
    expect(family).toContain("leg{fam.defaultLegs.length === 1");
    expect(family).toContain("title={fam.description");
  });
});
