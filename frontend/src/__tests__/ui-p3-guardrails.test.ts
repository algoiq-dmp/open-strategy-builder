// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * P3 guardrails: density/focus preferences, design-system tokens, truncation
 * cleanup and accessibility rules.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("P3 polish & consistency guardrails", () => {
  it("ui-store persists density and focus mode with actions", () => {
    const store = read("src/stores/ui-store.ts");
    expect(store).toContain('export type DensityMode = "compact" | "comfortable" | "presentation"');
    expect(store).toContain("density: DensityMode");
    expect(store).toContain("focusMode: boolean");
    expect(store).toContain("setDensity");
    expect(store).toContain("cycleDensity");
    expect(store).toContain("setFocusMode");
    expect(store).toContain("toggleFocusMode");
    expect(store).toContain('name: "osf-ui-preferences"');
    expect(store).toContain("partialize");
  });

  it("AppFrame, Topbar and Settings wire density, focus mode and shortcuts", () => {
    const frame = read("src/components/layout/app-frame.tsx");
    expect(frame).toContain('setAttribute("data-density", density)');
    expect(frame).toContain('setAttribute("data-focus-mode", focusMode ? "true" : "false")');
    expect(frame).toContain('data-testid="focus-mode-exit"');
    expect(frame).toContain('e.key.toLowerCase() === "f"');
    expect(frame).toContain('e.key.toLowerCase() === "d"');
    expect(frame).toContain('e.key === "Escape" && focusMode');

    const topbar = read("src/components/layout/topbar.tsx");
    expect(topbar).toContain("app-topbar");
    expect(topbar).toContain('data-testid="focus-mode-toggle"');
    expect(topbar).toContain("Enter focus mode");
    expect(read("src/components/layout/sidebar.tsx")).toContain("app-sidebar");

    const settings = read("src/app/settings/page.tsx");
    expect(settings).toContain('data-testid="density-select"');
    expect(settings).toContain('value="compact"');
    expect(settings).toContain('value="comfortable"');
    expect(settings).toContain('value="presentation"');
    expect(settings).toContain('data-testid="focus-mode-setting"');

    const palette = read("src/components/keyboard-shortcuts.tsx");
    expect(palette).toContain("Toggle focus mode");
    expect(palette).toContain("Cycle density");
  });

  it("globals.css implements design tokens, density modes, focus mode and a11y rules", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("--ds-radius-sm: 4px");
    expect(css).toContain("--ds-radius-md: 8px");
    expect(css).toContain("--ds-radius-lg: 12px");
    expect(css).toContain("--ds-space-1: 4px");
    expect(css).toContain("--ds-space-8: 32px");
    expect(css).toContain("--ds-focus-width: 2px");
    expect(css).toContain("--ds-type-floor: 12px");
    expect(css).toContain("--ds-status-success:");
    expect(css).toContain("--ds-status-danger:");
    expect(css).toContain("--ds-status-info:");
    expect(css).toContain("--radius: 8px");

    expect(css).toContain('html[data-density="compact"]');
    expect(css).toContain('html[data-density="presentation"]');
    expect(css).toMatch(/html\[data-density="presentation"\]\s*\{\s*font-size:\s*19px/);
    expect(css).toContain('html[data-focus-mode="true"]');
    expect(css).toContain(".app-sidebar");
    expect(css).toContain(".app-topbar");
    expect(css).toContain('html[data-focus-mode="true"] main#main');
    expect(css).toContain(':where(a, button, input, select, textarea, summary, [role="button"], [tabindex]):focus-visible');
    expect(css).toContain("@media (pointer: coarse)");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("removes truncation caps that wasted 1920 whitespace", () => {
    const sources = read("src/app/external-sources/page.tsx");
    expect(sources).not.toContain("max-w-[220px] truncate");
    expect(sources).toContain("break-all text-xs text-muted-foreground");

    const readiness = read("src/app/readiness/page.tsx");
    expect(readiness).not.toContain("max-w-[170px]");

    const detail = read("src/app/external-sources/[id]/page.tsx");
    expect(detail).not.toContain("max-w-[320px] truncate");
    expect(detail).toContain("line-clamp-2 break-words");

    const chat = read("src/components/ai-builder/chat-thread.tsx");
    expect(chat).toContain("2xl:max-w-[360px]");
  });

  it("documents the shared cross-app design system tokens", () => {
    const docPath = path.resolve(root, "..", "docs", "DESIGN_SYSTEM_TOKENS.md");
    expect(fs.existsSync(docPath)).toBe(true);
    const doc = fs.readFileSync(docPath, "utf8");
    expect(doc.toLowerCase()).toContain("design system tokens v1");
    expect(doc).toContain("--ds-radius-md");
    expect(doc).toContain("--ds-type-floor");
    expect(doc).toContain("Strategy Factory");
    expect(doc).toContain("Kuber Alpha Web");
  });
});
