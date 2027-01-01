// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * P2 workspace guardrails (22 Dec 2026):
 * management shells, marketing width, 3-column reading layout, modal scaling,
 * topbar actions / command palette and aligned strategy rows.
 */
const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.resolve(root, rel), "utf8");

describe("P2 UI workspace guardrails", () => {
  it("globals.css defines management, reading, marketing and dialog tokens", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".management-shell");
    expect(css).toContain(".management-split");
    expect(css).toContain(".management-rail");
    expect(css).toMatch(/\.management-shell\s*\{[\s\S]*grid-template-columns:\s*240px minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.management-split\s*\{[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) 380px/);
    expect(css).toContain(".reading-layout");
    expect(css).toMatch(/\.reading-layout\s*\{[\s\S]*grid-template-columns:\s*250px minmax\(0, 1fr\) 250px/);
    expect(css).toContain(".marketing-container");
    expect(css).toContain("max-width: 1440px");
    expect(css).toContain(".dialog-scale");
  });

  it("Settings uses a sticky section rail with a two-column card canvas", () => {
    const src = read("src/app/settings/page.tsx");
    expect(src).toContain('data-testid="settings-management"');
    expect(src).toContain("management-shell");
    expect(src).toContain('data-testid="settings-nav"');
    expect(src).toContain('data-testid="settings-cards"');
    for (const id of [
      "settings-appearance",
      "settings-validation",
      "settings-connectivity",
      "settings-api",
      "settings-ai",
      "settings-kuber-alpha",
      "settings-admin",
    ]) {
      expect(src).toContain(`id="${id}"`);
    }
    expect(src).toContain("xl:grid-cols-2");
  });

  it("Admin users and roles use full-width split table/detail layouts", () => {
    const users = read("src/app/admin/users/page.tsx");
    expect(users).toContain('data-testid="admin-users-layout"');
    expect(users).toContain('data-testid="admin-users-split"');
    expect(users).toContain("management-split");
    expect(users).toContain('data-testid="admin-user-detail"');
    expect(users).toContain("fillViewport");
    expect(users).toContain("stickyFirstColumn");

    const roles = read("src/app/admin/roles/page.tsx");
    expect(roles).toContain('data-testid="admin-roles-layout"');
    expect(roles).toContain('data-testid="admin-roles-split"');
    expect(roles).toContain('data-testid="admin-role-detail"');
    expect(roles).toContain('data-testid="admin-role-card"');
    expect(roles).toContain("management-rail");
  });

  it("Marketing pages use a 1440px container and fluid section padding", () => {
    const dirs = [
      path.resolve(root, "src/app/strategy-factory"),
      path.resolve(root, "src/components/strategy-factory"),
    ];
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (f.endsWith(".tsx")) files.push(f);
      }
    };
    dirs.forEach(walk);
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const s = fs.readFileSync(f, "utf8");
      expect(s, `${path.relative(root, f)} still uses max-w-7xl`).not.toContain("max-w-7xl");
      expect(s, `${path.relative(root, f)} still uses standalone py-24`).not.toMatch(/(?<!2xl:)py-24/);
    }
    const has1440 = files.some((f) => fs.readFileSync(f, "utf8").includes("max-w-[1440px]"));
    expect(has1440).toBe(true);
  });

  it("Docs article, docs hub, Help and Knowledge use 3-column reading layouts", () => {
    const article = read("src/app/docs/[slug]/page.tsx");
    expect(article).toContain('data-testid="docs-article-layout"');
    expect(article).toContain("reading-layout");
    expect(article).toContain('data-zone="nav"');
    expect(article).toContain('data-zone="article"');
    expect(article).toContain('data-zone="aside"');
    expect(article).toContain('data-testid="docs-nav"');
    expect(article).toContain('data-testid="docs-toc"');
    expect(article).toContain("On this page");
    expect(article).toContain('data-testid="docs-article"');

    const hub = read("src/app/docs/page.tsx");
    expect(hub).toContain('data-testid="docs-category-grid"');
    expect(hub).toContain("2xl:grid-cols-4");
    expect(hub).toContain("2xl:max-w-3xl");

    const help = read("src/components/help/help-panel.tsx");
    expect(help).toContain("2xl:max-w-[520px]");

    const knowledge = read("src/app/knowledge/page.tsx");
    expect(knowledge).toContain('data-testid="knowledge-context-panel"');
    expect(knowledge).toContain("2xl:flex");
    expect(knowledge).toContain("w-[260px]");
    expect(knowledge).toContain("Related entries");
  });

  it("Dialogs, drawers, topbar and command palette scale for 1920", () => {
    expect(read("src/components/ui/confirm-dialog.tsx")).toContain("2xl:max-w-lg");
    expect(read("src/components/strategies/activity-drawer.tsx")).toContain("2xl:max-w-[560px]");
    expect(read("src/components/builder/knowledge-panel.tsx")).toContain("2xl:w-[480px]");
    expect(read("src/components/external-sources/source-dialog.tsx")).toContain("2xl:max-w-3xl");
    expect(read("src/components/external-sources/template-versions-dialog.tsx")).toContain("2xl:max-w-3xl");
    expect(read("src/components/strategies/strategy-edit-dialog.tsx")).toContain("2xl:max-w-lg");

    const topbar = read("src/components/layout/topbar.tsx");
    expect(topbar).toContain('data-testid="topbar-quick-actions"');
    expect(topbar).toContain("New Strategy");
    expect(topbar).toContain("xl:min-w-[220px] 2xl:min-w-[280px]");

    const palette = read("src/components/keyboard-shortcuts.tsx");
    expect(palette).toContain("2xl:max-w-[780px]");
    expect(palette).toContain("2xl:grid-cols-2");
    expect(palette).not.toContain('action: "/executions"');
    expect(palette).toContain("/connectivity");
  });

  it("Strategy Bank rows align in a responsive CSS grid", () => {
    const src = read("src/app/strategies/page.tsx");
    expect(src).toContain('data-testid="strategy-row"');
    expect(src).toContain("xl:grid-cols-[minmax(0,1fr)_150px_150px_108px_auto]");
    expect(src).toContain("group grid cursor-pointer grid-cols-1");
  });

  it("Settings rail scroll-spy and marketing sticky TOC are wired", () => {
    const settings = read("src/app/settings/page.tsx");
    expect(settings).toContain("activeSection");
    expect(settings).toContain('aria-current={activeSection === item.id ? "location" : undefined}');
    expect(settings).toContain('data-testid="settings-nav-link"');
    expect(settings).toContain('addEventListener("scroll", update');

    const toc = read("src/components/strategy-factory/marketing-toc.tsx");
    expect(toc).toContain('data-testid="marketing-toc"');
    expect(toc).toContain('aria-label="On this page"');
    expect(toc).toContain('aria-current={activeId === item.id ? "location" : undefined}');
    expect(toc).toContain("3xl:block");

    for (const rel of [
      "src/app/strategy-factory/page.tsx",
      "src/app/strategy-factory/docs/page.tsx",
      "src/app/strategy-factory/api/page.tsx",
      "src/app/strategy-factory/architecture/page.tsx",
      "src/app/strategy-factory/certification/page.tsx",
    ]) {
      expect(read(rel), `${rel} should render MarketingToc`).toContain("<MarketingToc />");
    }
  });
});
