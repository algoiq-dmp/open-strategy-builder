// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * UI/UX page-audit Sprint 1 guardrails (2027-01-02).
 *
 * Locks in the approved suggestions implemented for the shared hook and the
 * core workflow pages: Dashboard, Strategy Bank, Builder, Testing, Readiness
 * and Settings.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("UI/UX Sprint 1 (2027-01-02)", () => {
  it("adds the SSR-safe persistent state hook", () => {
    const hook = read("src/hooks/use-persistent-state.ts");
    expect(hook).toContain("export function usePersistentState");
    expect(hook).toContain("window.localStorage.getItem(key)");
    expect(hook).toContain("window.localStorage.setItem(key");
    expect(hook).toContain("loaded.current");
  });

  it("Dashboard: 4 primary KPI tiles, role-aware CTA, first-run checklist, clickable readiness stats", () => {
    const dash = read("src/app/dashboard/page.tsx");
    expect((dash.match(/data-testid="dashboard-kpi-tile"/g) ?? []).length).toBe(4);
    expect(dash).toContain('user?.role === "risk_approver"');
    expect(dash).toContain('user?.role === "analyst"');
    expect(dash).toContain('data-testid="dashboard-first-run-checklist"');
    expect(dash).toContain('data-testid="dashboard-last-refreshed"');
    expect(dash).toContain('aria-label={`Action needed: ${readinessSummary.actionNeeded} strategies');
    expect(dash).toContain("Review Testing");
    expect(dash).toContain("canAuthor");
  });

  it("Strategy Bank: saved views, search, selection + bulk bar, duplicate action, richer empty state", () => {
    const src = read("src/app/strategies/page.tsx");
    expect(src).toContain("usePersistentState<BankView>");
    expect(src).toContain("BANK_VIEWS");
    expect(src).toContain('data-testid="strategy-bulk-bar"');
    expect(src).toContain("Queue sync selected");
    expect(src).toContain("Compare selected");
    expect(src).toContain("Export selected");
    expect(src).toContain("handleDuplicate");
    expect(src).toContain("aria-label={`Duplicate ${strategy.name}`}");
    expect(src).toContain("aria-label={`Select ${strategy.name}`}");
    expect(src).toContain("Select all visible");
    expect(src).toContain("Clear filters");
    expect(src).toContain("/import");
    expect(src).toContain("/docs");
    expect(src).toContain('placeholder="Search name, family, owner, market…"');
  });

  it("Builder: save status pill, validation summary, sidebar issue badges + active subtitle only, compact More menu", () => {
    const page = read("src/app/builder/page.tsx");
    expect(page).toContain('data-testid="builder-save-status"');
    expect(page).toContain('data-testid="builder-validation-summary"');
    expect(page).toContain('<PageInfo');
    expect(page).toContain("compactTools");
    expect(page).toContain("renderToolButtons");
    expect(page).toContain('aria-live="polite"');
    expect(page).toContain("Step {currentStep} of 10 · {wizardSteps[currentStep - 1]?.title}");

    const sidebar = read("src/components/builder/wizard-sidebar.tsx");
    expect(sidebar).toContain("validateStep");
    expect(sidebar).toContain("stepIssues");
    expect(sidebar).toContain("data-testid={`wizard-step-${step.id}`}");
    expect(sidebar).toContain("data-errors={issues}");
    expect(sidebar).toMatch(/isActive \? \(\s*<div className="text-meta mt-0\.5 text-primary">/);
  });

  it("Testing Master Control: clickable KPI filters, quick filter chips, section jumps, loading + sticky first column", () => {
    const src = read("src/app/testing/page.tsx");
    expect(src).toContain("type TestingQuickFilter");
    expect(src).toContain("matchesQuickFilter");
    expect(src).toContain("QUICK_FILTER_CHIPS");
    expect(src).toContain("aria-pressed={quickFilter === k.filter}");
    expect(src).toContain('data-testid={`testing-filter-${chip.value}`}');
    expect(src).toContain('data-testid="testing-kpi-tile"');
    expect(src).toContain('"#approval-centre"');
    expect(src).toContain('"#testing-health-table"');
    expect(src).toContain('"#bug-monitor"');
    expect(src).toContain('"#report-centre"');
    expect(src).toContain('id="testing-health-table"');
    expect(src).toContain('id="bug-monitor"');
    expect(src).toContain('id="report-centre"');
    expect(src).toContain("Loading strategy testing status…");
    expect(src).toContain("Requires trader or admin");
    expect(src).toContain("Critical safety override: health is capped");
  });

  it("Readiness: saved views, next-action column, bulk sync, score info, collapsible Route A, freshness + read-only note", () => {
    const src = read("src/app/readiness/page.tsx");
    expect(src).toContain("usePersistentState<ReadinessFilter>");
    expect(src).toContain('data-testid={`readiness-view-${option.value}`}');
    expect(src).toContain("nextActionForRow");
    expect(src).toContain("Next action");
    expect(src).toContain("bulkSyncMutation");
    expect(src).toContain('data-testid="readiness-bulk-bar"');
    expect(src).toContain('data-testid="readiness-route-a-toggle"');
    expect(src).toContain('data-testid="readiness-route-a-panels"');
    expect(src).toContain('data-testid="readiness-last-updated"');
    expect(src).toContain("Read-only view (");
    expect(src).toContain("<PageInfo");
    expect(src).toContain("FILTER_OPTIONS");
    expect(src).toContain("Select all visible strategies eligible for sync");
    expect(src).toContain("colSpan={7}");
  });

  it("Settings: title info description, grouped searchable rail, hidden non-matching cards, dirty/saved validation state", () => {
    const src = read("src/app/settings/page.tsx");
    expect(src).toContain("subtitle=\"Appearance and validation preferences are stored in this browser.");
    expect(src).toContain("Search settings sections");
    expect(src).toContain("sectionQuery");
    expect(src).toContain("hiddenClass");
    expect(src).toContain("Personal");
    expect(src).toContain("Integrations");
    expect(src).toContain("Administration");
    expect(src).toContain('data-testid="settings-validation-dirty"');
    expect(src).toContain('data-testid="settings-validation-clean"');
    expect(src).toContain("resetValidationDefaults");
    expect(src).toContain("Reset to defaults");
    expect(src).toContain("<PageInfo");
    expect(src).toContain("Troubleshooting AI configuration errors");
  });
});
