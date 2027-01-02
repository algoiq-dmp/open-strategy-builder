// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * UI/UX page-audit Sprint 2 guardrails (2027-01-02).
 *
 * Detail and data workspaces: Compare, Import, Legacy Templates,
 * Strategy dossier, Testing detail and Login.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("UI/UX Sprint 2 (2027-01-02)", () => {
  it("Compare: shareable ?ids=, differences-only toggle, CSV export, column links, empty-state actions", () => {
    const src = read("src/app/compare/page.tsx");
    expect(src).toContain("initialisedFromUrl");
    expect(src).toContain('params.get("ids")');
    expect(src).toContain("url.searchParams.set(\"ids\"");
    expect(src).toContain('data-testid="compare-differences-only"');
    expect(src).toContain("differencesOnly");
    expect(src).toContain("exportCSV");
    expect(src).toContain("strategy-comparison.csv");
    expect(src).toContain("identical hidden");
    expect(src).toContain('data-testid="compare-empty-selection"');
    expect(src).toContain("Comparison is advisory only");
    expect(src).toContain("href={`/strategies/${id}/docs`}");
    expect(src).toContain("href={`/testing/${id}`}");
    expect(src).toContain("min-w-[720px]");
  });

  it("Import: 3-step indicator, keyboard drop zone, load-into-builder draft action, result links, retry", () => {
    const src = read("src/app/import/page.tsx");
    expect(src).toContain('data-testid="import-dropzone"');
    expect(src).toContain("role=\"button\"");
    expect(src).toContain("onKeyDown");
    expect(src).toContain("STEPS");
    expect(src).toContain("data-testid={`import-step-${step.key}`}");
    expect(src).toContain("openInBuilder");
    expect(src).toContain("loadStrategy(strategy as Strategy, { markSaved: false })");
    expect(src).toContain("Open in Builder (unsaved draft)");
    expect(src).toContain("Open Strategy Bank");
    expect(src).toContain('data-testid="import-error"');
    expect(src).toContain("Try another ZIP");
    expect(src).toContain("Nothing is uploaded or activated");
    expect(src).toContain("aria-label=\"Strategy package ZIP file\"");
  });

  it("Legacy Templates: read-only banner, type chips, clear filters, equal-height cards", () => {
    const src = read("src/app/templates/page.tsx");
    expect(src).toContain("title=\"Legacy Templates\"");
    expect(src).toContain('data-testid="legacy-templates-banner"');
    expect(src).toContain("Open Risk Templates");
    expect(src).toContain("Open Adjustments");
    expect(src).toContain("typeCounts");
    expect(src).toContain("Clear filters");
    expect(src).toContain("auto-rows-fr");
    expect(src).toContain("flex h-full flex-col");
    expect(src).toContain("This catalogue is read-only.");
    expect(src).toContain("Manage Rule Templates");
    expect(src).toContain("No legacy adjustment templates");
  });

  it("Strategy dossier: TOC, anchored sections, copy controls, role-aware edit, print, JSON download + collapsed details", () => {
    const src = read("src/app/strategies/[id]/docs/page.tsx");
    expect(src).toContain('data-testid="dossier-toc"');
    expect(src).toContain('id="dossier-description"');
    expect(src).toContain('id="dossier-readiness"');
    expect(src).toContain('id="dossier-legs"');
    expect(src).toContain('id="dossier-entry-rules"');
    expect(src).toContain('id="dossier-risk"');
    expect(src).toContain('id="dossier-kavach"');
    expect(src).toContain('id="dossier-exit"');
    expect(src).toContain('id="dossier-adjustments"');
    expect(src).toContain('id="dossier-eligibility"');
    expect(src).toContain('id="dossier-json"');
    expect(src).toContain("CopyButton");
    expect(src).toContain('testId="dossier-copy-id"');
    expect(src).toContain('testId="dossier-copy-json"');
    expect(src).toContain("useOptionalAuth");
    expect(src).toContain("canAuthor");
    expect(src).toContain("Print / PDF");
    expect(src).toContain("Download JSON");
    expect(src).toContain('data-testid="dossier-json-details"');
    expect(src).toContain("break-all");
  });

  it("Auth context exposes optional auth hook for standalone read-only pages", () => {
    const src = read("src/lib/auth-context.tsx");
    expect(src).toContain("export function useOptionalAuth");
    expect(src).toContain("return useContext(AuthContext)");
  });

  it("Testing detail: sticky header, section jump nav, health cap info, config-hash retest banner, anchored sections, error retry", () => {
    const src = read("src/app/testing/[id]/page.tsx");
    expect(src).toContain('data-testid="testing-detail-nav"');
    expect(src).toContain('href: "#td-overview"');
    expect(src).toContain('href: "#td-approvals"');
    expect(src).toContain('href: "#td-morning"');
    expect(src).toContain('href: "#td-bugs"');
    expect(src).toContain('href: "#td-reports"');
    expect(src).toContain('href: "#td-history"');
    expect(src).toContain('id="td-overview"');
    expect(src).toContain('id="td-approvals"');
    expect(src).toContain('id="td-morning"');
    expect(src).toContain('id="td-bugs"');
    expect(src).toContain('id="td-reports"');
    expect(src).toContain('id="td-history"');
    expect(src).toContain('data-testid="testing-config-hash-banner"');
    expect(src).toContain("Run Test All for current config");
    expect(src).toContain("Why health can be capped");
    expect(src).toContain("sticky");
    expect(src).toContain("Retry");
  });

  it("Login: password visibility toggle, caps lock warning, specific errors, return-path context, autofocus + aria-live", () => {
    const src = read("src/app/login/page.tsx");
    expect(src).toContain("showPassword");
    expect(src).toContain("Hide password");
    expect(src).toContain("Show password");
    expect(src).toContain("capsLockOn");
    expect(src).toContain("Caps Lock appears to be on.");
    expect(src).toContain("describeLoginError");
    expect(src).toContain("Too many sign-in attempts");
    expect(src).toContain("hasReturnPath");
    expect(src).toContain("you will return to");
    expect(src).toContain("autoFocus");
    expect(src).toContain("autoComplete=\"username\"");
    expect(src).toContain("autoComplete=\"current-password\"");
    expect(src).toContain('role="alert"');
    expect(src).toContain("aria-live=\"assertive\"");
    expect(src).toContain("Support or custom accounts can be typed manually");
    expect(src).toContain("PageInfo");
  });
});
