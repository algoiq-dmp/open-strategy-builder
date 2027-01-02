// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * UI/UX page-audit Sprint 2 remaining guardrails (2027-01-02).
 *
 * Rule Templates, External Sources, Versions, Adjustments, Library, Compiler
 * sessions, Backtest, Knowledge, Docs, Connectivity and Admin/Users/Roles.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("UI/UX Sprint 2 remaining pages (2027-01-02)", () => {
  it("Risk Templates: renamed title, clear filters, status legend, source/strategy links, empty hint", () => {
    const src = read("src/app/rule-templates/page.tsx");
    expect(src).toContain('title="Risk Templates"');
    expect(src).toContain("Clear filters");
    expect(src).toContain("Status legend");
    expect(src).toContain("TEMPLATE_STATUS_META");
    expect(src).toContain("href={`/external-sources/${template.source.id}`}");
    expect(src).toContain("href={`/strategies/${encodeURIComponent(template.baseStrategyId)}/docs`}");
    expect(src).toContain("Risk Templates hold reusable limits");
    expect(src).toContain("read-only role");
  });

  it("External Sources: configuration banner + legend, search/status filters, richer empty state, read-only note", () => {
    const src = read("src/app/external-sources/page.tsx");
    expect(src).toContain('data-testid="external-sources-banner"');
    expect(src).toContain("Configuration only.");
    expect(src).toContain("Search external sources");
    expect(src).toContain("Filter sources by status");
    expect(src).toContain("visibleSources");
    expect(src).toContain("Clear filters");
    expect(src).toContain("Credentials are sealed by the vault");
    expect(src).toContain("Read-only");
    expect(src).toContain("data-testid=\"sources-kpi-strip\"");
    expect(src).toContain("fillViewport");
    expect(src).toContain("stickyFirstColumn");
  });

  it("External Source detail: URL tabs, sticky tabs, copy source ID, collapsible Route A card, read-only note", () => {
    const src = read("src/app/external-sources/[id]/page.tsx");
    expect(src).toContain("useEffect");
    expect(src).toContain("changeTab");
    expect(src).toContain('url.searchParams.set("tab", next)');
    expect(src).toContain('data-testid="source-detail-tabs"');
    expect(src).toContain('data-testid="source-route-a-toggle"');
    expect(src).toContain("bindingOpen");
    expect(src).toContain("source-route-a-binding");
    expect(src).toContain("Copy source ID");
    expect(src).toContain("Read-only role");
    expect(src).toContain("active / ${mappings.length} total");
  });

  it("Versions: linkable tabs, search/author filter, timeline, export JSON, links, richer rollback confirm", () => {
    const src = read("src/app/versions/page.tsx");
    expect(src).toContain("changeTab");
    expect(src).toContain('url.searchParams.set("tab", next)');
    expect(src).toContain("Search versions and audit log");
    expect(src).toContain("Filter versions by author");
    expect(src).toContain("filteredVersions");
    expect(src).toContain("filteredAudit");
    expect(src).toContain('data-testid="versions-timeline"');
    expect(src).toContain('data-testid="version-row"');
    expect(src).toContain("Latest");
    expect(src).toContain("exportVersionJson");
    expect(src).toContain("Download snapshot JSON");
    expect(src).toContain("rollbackEntry");
    expect(src).toContain("status may be downgraded");
    expect(src).toContain("Clear filters");
  });

  it("Adjustments: consistent title, callout links, search/type/state filters, empty states, dependency warning", () => {
    const src = read("src/app/adjustments/page.tsx");
    expect(src).toContain('title="Adjustments"');
    expect(src).toContain('data-testid="adjustments-callout"');
    expect(src).toContain("Open Risk Templates");
    expect(src).toContain("Search adjustment templates");
    expect(src).toContain("Filter by type");
    expect(src).toContain("Filter by enabled state");
    expect(src).toContain("filteredTemplates");
    expect(src).toContain("Clear filters");
    expect(src).toContain("dependentTemplates");
    expect(src).toContain("other template");
    expect(src).toContain("Read-only");
  });

  it("Library: URL tab, search/sort, card affordance, richer empty states, read-only header meta", () => {
    const src = read("src/app/library/page.tsx");
    expect(src).toContain("changeTab");
    expect(src).toContain('url.searchParams.set("tab", next)');
    expect(src).toContain("Search library by name, market, category");
    expect(src).toContain("Sort library items");
    expect(src).toContain("Open dossier");
    expect(src).toContain("Clear search");
    expect(src).toContain("library-empty-state");
    expect(src).toContain("data-testid=\"library-item-card\"");
    expect(src).toContain("READY / ACTIVE only");
  });

  it("Compiler sessions: design-aid note, search/sort, examples, visible delete, accessible Links; detail header + safety note", () => {
    const list = read("src/app/compiler/sessions/page.tsx");
    expect(list).toContain('data-testid="compiler-design-aid-note"');
    expect(list).toContain("Search compiler sessions");
    expect(list).toContain("Sort compiler sessions");
    expect(list).toContain("SESSION_EXAMPLES");
    expect(list).toContain("visibleSessions");
    expect(list).toContain("Open session");
    expect(list).toContain("Clear search");
    expect(list).toContain("No sessions match");
    expect(list).not.toContain("opacity-0 group-hover:opacity-100");

    const detail = read("src/app/compiler/sessions/[id]/page.tsx");
    expect(detail).toContain('data-testid="compiler-session-workspace"');
    expect(detail).toContain("Compiler Session Workspace");
    expect(detail).toContain('data-testid="compiler-session-safety-note"');
    expect(detail).toContain("Design aid only.");
    expect(detail).toContain("ConversationWorkspace");
  });

  it("Backtest: date/cost presets, validation hint, gross vs net metrics, export actions, trade filters, empty guide", () => {
    const src = read("src/app/backtest/page.tsx");
    expect(src).toContain('data-testid="backtest-empty-guide"');
    expect(src).toContain("applyDatePreset");
    expect(src).toContain("applyCostPreset");
    expect(src).toContain("Last {preset.label}");
    expect(src).toContain("Zero costs");
    expect(src).toContain("Illustrative retail");
    expect(src).toContain('data-testid="backtest-validation-hint"');
    expect(src).toContain('data-testid="backtest-error"');
    expect(src).toContain('data-testid="backtest-results"');
    expect(src).toContain("Gross Return");
    expect(src).toContain("before fees + slippage");
    expect(src).toContain("Trade log CSV");
    expect(src).toContain("Result JSON");
    expect(src).toContain("Filter trades");
    expect(src).toContain("Sort trades");
    expect(src).toContain("No trades match this filter");
  });

  it("Knowledge: persisted sidebar, inline validation, copy/print entry actions", () => {
    const src = read("src/app/knowledge/page.tsx");
    expect(src).toContain("usePersistentState<boolean>(\"osf-knowledge-sidebar-collapsed\", false)");
    expect(src).toContain("Title is required.");
    expect(src).toContain("Content is required before saving.");
    expect(src).toContain("aria-invalid={!newEntry.title.trim()}");
    expect(src).toContain("aria-invalid={!newEntry.content.trim()}");
    expect(src).toContain("Copy entry");
    expect(src).toContain("Print");
    expect(src).toContain('data-testid="knowledge-context-panel"');
    expect(src).toContain("w-[260px]");
  });

  it("Docs hub & article: search hints/clear/no-results/start-here/category counts; article progress/scrollspy/print/copy/prev-next", () => {
    const hub = read("src/app/docs/page.tsx");
    expect(hub).toContain('data-testid="docs-start-here"');
    expect(hub).toContain("Search documentation");
    expect(hub).toContain("Clear documentation search");
    expect(hub).toContain("No documentation matches your search");
    expect(hub).toContain("article");
    expect(hub).toContain("Filter this category");
    expect(hub).toContain("data-testid=\"docs-category-grid\"");
    expect(hub).toContain("2xl:grid-cols-4");

    const article = read("src/app/docs/[slug]/page.tsx");
    expect(article).toContain('data-testid="docs-reading-progress"');
    expect(article).toContain("IntersectionObserver");
    expect(article).toContain("activeSection");
    expect(article).toContain("aria-current={activeSection === i ? \"location\" : undefined}");
    expect(article).toContain("Copy link");
    expect(article).toContain("Print / PDF");
    expect(article).toContain("Copy code snippet");
    expect(article).toContain("Was this article helpful?");
    expect(article).toContain("previousArticle");
    expect(article).toContain("nextArticle");
    expect(article).toContain('data-testid="docs-article-layout"');
  });

  it("Connectivity: info-only description + boundary meta, no permanent paragraph", () => {
    const src = read("src/app/connectivity/page.tsx");
    expect(src).toContain("subtitle=");
    expect(src).toContain("No live trading, no positions and no trade imports");
    expect(src).toContain("Stage 2 boundary");
    expect(src).not.toContain("Read-only engine connectivity: DXCC engine information &amp; live status, Lakshmi");
  });

  it("Admin overview, users and roles: refresh/links/status cards, filters/validation, grouped permissions/dirty bar/system protection", () => {
    const admin = read("src/app/admin/page.tsx");
    expect(admin).toContain('data-testid="admin-overview-refresh"');
    expect(admin).toContain("Last updated");
    expect(admin).toContain("Retry metrics");
    expect(admin).toContain("Service Status");
    expect(admin).toContain("Back to dashboard");
    expect(admin).toContain("Admin-only surfaces never expose trading execution");
    expect(admin).not.toContain("System Terminal");

    const users = read("src/app/admin/users/page.tsx");
    expect(users).toContain("Filter users by role");
    expect(users).toContain("Filter users by status");
    expect(users).toContain("Clear filters");
    expect(users).toContain("duplicateEmail");
    expect(users).toContain("passwordValid");
    expect(users).toContain("Password must be at least 8 characters.");
    expect(users).toContain("Prefer deactivation");
    expect(users).toContain('data-testid="admin-users-layout"');
    expect(users).toContain("fillViewport");
    expect(users).toContain("stickyFirstColumn");

    const roles = read("src/app/admin/roles/page.tsx");
    expect(roles).toContain("PERMISSION_MODULES");
    expect(roles).toContain("setGroupPermissions");
    expect(roles).toContain("Filter permissions");
    expect(roles).toContain("formDirty");
    expect(roles).toContain("Unsaved changes");
    expect(roles).toContain("Reset");
    expect(roles).toContain("Protected system role");
    expect(roles).toContain("System roles cannot be deleted");
    expect(roles).toContain('data-testid="admin-roles-layout"');
    expect(roles).toContain('data-testid="admin-role-card"');
  });
});
