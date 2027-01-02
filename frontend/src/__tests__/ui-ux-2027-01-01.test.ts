// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * UI/UX improvement guardrails (2027-01-01 pass).
 *
 * Locks in the readable typography scale, shared state components and the
 * removal of canned/mock assistant answers and emoji UI icons.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx|ts|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("UI/UX 2027-01-01 foundation", () => {
  it("tailwind exposes the readable typography scale (xs=13px, semantic aliases)", () => {
    const config = read("tailwind.config.ts");
    expect(config).toContain('xs: ["0.8125rem"');
    expect(config).toContain('meta: ["0.8125rem"');
    expect(config).toContain('label: ["0.875rem"');
    expect(config).toContain('body: ["0.9375rem"');
    expect(config).toContain('section: ["1.0625rem"');
    expect(config).toContain('kpi: ["1.75rem"');
  });

  it("globals.css defines the typography tokens and readable helpers", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("--ds-type-meta: 13px");
    expect(css).toContain("--ds-type-label: 14px");
    expect(css).toContain("--ds-type-body: 15px");
    expect(css).toContain("--ds-type-section: 17px");
    expect(css).toContain("--ds-type-title: 22px");
    expect(css).toContain("--ds-type-kpi: 30px");
    expect(css).toContain(".ds-page-title");
    expect(css).toContain(".ds-section-title");
    expect(css).toContain(".ds-body");
    expect(css).toContain(".ds-label");
    expect(css).toContain(".ds-meta");
    expect(css).toContain(".ds-kpi-value");
    expect(css).toContain(".ds-table");
  });

  it("shared StatusBadge, EmptyState and ErrorState primitives are exported", () => {
    const index = read("src/components/ui/index.ts");
    expect(index).toContain('export { StatusBadge } from "./status-badge"');
    expect(index).toContain('export { ErrorState } from "./error-state"');
    expect(index).toContain('export { EmptyState } from "./empty-state"');
    const status = read("src/components/ui/status-badge.tsx");
    expect(status).toContain("aria-hidden");
    expect(status).toContain("tooltip");
    const error = read("src/components/ui/error-state.tsx");
    expect(error).toContain('role="alert"');
    expect(error).toContain("requestId");
    const empty = read("src/components/ui/empty-state.tsx");
    expect(empty).toContain("hint?: string");
  });

  it("UI primitives enforce 14px minimum on controls, labels and table cells", () => {
    expect(read("src/components/ui/input.tsx")).toContain('className?.replace(/\\btext-xs\\b/g, "text-sm")');
    expect(read("src/components/ui/select.tsx")).toContain('className?.replace(/\\btext-xs\\b/g, "text-sm")');
    expect(read("src/components/ui/label.tsx")).toContain('className?.replace(/\\btext-xs\\b/g, "text-sm")');
    expect(read("src/components/ui/button.tsx")).toContain('sm: "h-8 px-3 text-sm"');
    const table = read("src/components/ui/data-table.tsx");
    expect(table).toContain("ds-table");
    expect(table).toContain("align-middle text-sm text-foreground");
  });

  it("no canned/mock assistant responses remain in the public AI panel", () => {
    const ask = read("src/components/strategy-factory/ai-ask.tsx");
    expect(ask).not.toContain("mockResponses");
    expect(ask).not.toContain("Preview the assistant with sample answers");
    expect(ask).not.toContain("canned knowledge answers");
    expect(ask).toContain('"/llm/generate"');
    expect(ask).toContain("never shows sample answers");
  });

  it("dashboard uses real backend health, shared status/error components and no fake telemetry", () => {
    const dash = read("src/app/dashboard/page.tsx");
    expect(dash).toContain("useBackendHealth");
    expect(dash).toContain("StatusBadge");
    expect(dash).toContain("ErrorState");
    expect(dash).toContain('data-testid="dashboard-system-status"');
    expect(dash).toContain("Strategy Factory never routes orders");
  });

  it("environment label defaults to a non-production LOCAL label (no fake PAPER claim)", () => {
    const sidebar = read("src/components/layout/sidebar.tsx");
    const topbar = read("src/components/layout/topbar.tsx");
    expect(sidebar).toContain('process.env.NEXT_PUBLIC_APP_ENV || "local"');
    expect(topbar).toContain('process.env.NEXT_PUBLIC_APP_ENV || "local"');
    expect(topbar).not.toContain("no real orders are routed");
  });

  it("no emoji are used as UI icons in previously offending surfaces", () => {
    const hasEmoji = (text: string) => {
      for (const ch of Array.from(text)) {
        const cp = ch.codePointAt(0) ?? 0;
        if (
          (cp >= 0x1f300 && cp <= 0x1faff) ||
          (cp >= 0x2600 && cp <= 0x27bf) ||
          cp === 0x2713 ||
          cp === 0x2717 ||
          cp === 0x26a0
        ) {
          return true;
        }
      }
      return false;
    };
    for (const rel of [
      "src/app/strategy-factory/certification/page.tsx",
      "src/app/strategy-factory/certification/reports/[name]/page.tsx",
      "src/app/strategy-factory/testing/svl/page.tsx",
      "src/app/strategy-factory/guidelines/page.tsx",
      "src/app/testing/[id]/page.tsx",
    ]) {
      expect(hasEmoji(read(rel)), `${rel} still contains emoji icon characters`).toBe(false);
    }
  });

  it("icon-only controls added in this pass have accessible names", () => {
    for (const [rel, marker] of [
      ["src/components/compiler/chat-input.tsx", 'aria-label="Send message"'],
      ["src/components/compiler/voice-input.tsx", 'aria-label={isListening ? "Stop listening" : "Start voice input"}'],
      ["src/components/help/help-panel.tsx", 'aria-label="Clear help search"'],
      ["src/components/strategy-doc-viewer.tsx", "aria-label={`Download ${selectedFile.filename}`}"],
      ["src/app/strategy-factory/testing/svl/page.tsx", "aria-label={isExpanded ? `Hide details for ${tc.id}` : `Show details for ${tc.id}`}"],
    ] as const) {
      expect(read(rel), `${rel} missing ${marker}`).toContain(marker);
    }
  });

  it("small-text audit: no arbitrary sub-13px utilities anywhere in src", () => {
    const offenders: string[] = [];
    for (const file of walk(path.resolve(root, "src"))) {
      const text = fs.readFileSync(file, "utf8");
      const matches = text.match(/text-\[(?:[0-9]|1[0-2])(?:\.\d+)?px\]/g);
      if (matches) offenders.push(`${path.relative(root, file)}: ${matches.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });

  it("small-text audit: no CSS font-size below 13px in stylesheets", () => {
    const offenders: string[] = [];
    for (const file of walk(path.resolve(root, "src"))) {
      if (!/\.css$/.test(file)) continue;
      const text = fs.readFileSync(file, "utf8");
      const matches = text.match(/font-size:\s*(?:[0-9]|1[0-2])(?:\.\d+)?px/g);
      if (matches) offenders.push(`${path.relative(root, file)}: ${matches.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });

  it("marketing feature/FAQ copy does not claim an in-app paper-trading engine or one-click live execution", () => {
    const features = read("src/data/strategy-factory/features.ts");
    expect(features).not.toContain("Paper Trading Engine");
    expect(features).not.toContain("One-click deployment");
    expect(features).toContain("Kuber Alpha Validation Handoff");
    const faqs = read("src/data/strategy-factory/faqs.ts");
    expect(faqs).not.toContain("paper trading engine runs the strategy");
    expect(faqs).toContain("Strategy Factory does not run a paper-trading engine");
  });
});
