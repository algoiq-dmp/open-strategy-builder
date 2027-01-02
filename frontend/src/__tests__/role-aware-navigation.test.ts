// @vitest-environment node
import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  getMenuItemsForRole,
  getRoleWorkspaceLabel,
  getSectionLabel,
  menuItems,
  sectionsInOrder,
} from "@/lib/menu-data";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("role-aware sidebar and header split", () => {
  it("gives every role a distinct, least-privilege navigation set", () => {
    const viewerPaths = getMenuItemsForRole("viewer").map((i) => i.path);
    const analystPaths = getMenuItemsForRole("analyst").map((i) => i.path);
    const traderPaths = getMenuItemsForRole("trader").map((i) => i.path);
    const riskPaths = getMenuItemsForRole("risk_approver").map((i) => i.path);
    const adminPaths = getMenuItemsForRole("admin").map((i) => i.path);

    // Viewer/read-only: no authoring, no admin/platform tabs.
    expect(viewerPaths).toEqual(
      expect.arrayContaining(["/dashboard", "/strategies", "/testing", "/readiness", "/library", "/knowledge", "/docs"]),
    );
    for (const forbidden of ["/builder", "/ai-builder", "/import", "/admin", "/admin/users", "/connectivity", "/rule-templates"]) {
      expect(viewerPaths, `viewer must not see ${forbidden}`).not.toContain(forbidden);
    }

    // Analyst: review + AI validation + backtest, no authoring/config/admin.
    expect(analystPaths).toEqual(
      expect.arrayContaining(["/dashboard", "/strategies", "/testing", "/readiness", "/ai-builder", "/backtest", "/compare"]),
    );
    for (const forbidden of ["/builder", "/external-sources", "/rule-templates", "/import", "/compiler/sessions", "/admin", "/connectivity", "/versions", "/adjustments"]) {
      expect(analystPaths, `analyst must not see ${forbidden}`).not.toContain(forbidden);
    }

    // Trader: authoring + validation + config, but no admin/platform tabs.
    expect(traderPaths).toEqual(
      expect.arrayContaining(["/builder", "/ai-builder", "/external-sources", "/rule-templates", "/import", "/backtest", "/versions", "/adjustments"]),
    );
    for (const forbidden of ["/admin", "/admin/users", "/admin/roles", "/connectivity", "/templates", "/settings"]) {
      expect(traderPaths, `trader must not see ${forbidden}`).not.toContain(forbidden);
    }

    // Risk approver: governance/review only, no authoring or admin tabs.
    expect(riskPaths).toEqual(
      expect.arrayContaining(["/dashboard", "/strategies", "/testing", "/readiness", "/library", "/knowledge", "/docs"]),
    );
    for (const forbidden of ["/builder", "/ai-builder", "/import", "/admin", "/admin/users", "/connectivity", "/versions", "/adjustments"]) {
      expect(riskPaths, `risk_approver must not see ${forbidden}`).not.toContain(forbidden);
    }

    // Admin: distinct administration/platform tab set.
    expect(adminPaths).toEqual(
      expect.arrayContaining(["/admin", "/admin/users", "/admin/roles", "/connectivity", "/builder", "/rule-templates", "/versions", "/adjustments"]),
    );
    expect(adminPaths).not.toContain("/settings"); // settings lives in account menu only
    expect(adminPaths).not.toContain("/templates"); // legacy templates hidden from sidebar
    expect(viewerPaths).not.toEqual(adminPaths);
    expect(analystPaths).not.toEqual(traderPaths);
    expect(riskPaths).not.toEqual(traderPaths);
  });

  it("hides sidebar-only legacy/settings routes but keeps them registered for help/account menu", () => {
    const hidden = menuItems.filter((item) => item.sidebarHidden).map((item) => item.path);
    expect(hidden).toEqual(expect.arrayContaining(["/templates", "/settings"]));
    for (const role of ["admin", "trader", "analyst", "risk_approver", "viewer"]) {
      const paths = getMenuItemsForRole(role).map((item) => item.path);
      expect(paths).not.toContain("/templates");
      expect(paths).not.toContain("/settings");
    }
  });

  it("keeps the primary workspace order and exposes clear section/role labels", () => {
    expect(menuItems.filter((i) => i.section === "Factory").map((i) => i.path)).toEqual([
      "/dashboard",
      "/strategies",
      "/builder",
      "/testing",
      "/readiness",
    ]);
    expect(sectionsInOrder).toEqual([
      "Factory",
      "Build",
      "Validate",
      "Reference",
      "Connectivity",
      "Manage",
      "Administration",
    ]);
    expect(getSectionLabel("Factory")).toBe("Workspace");
    expect(getSectionLabel("Build")).toBe("Author");
    expect(getRoleWorkspaceLabel("admin")).toBe("Admin workspace");
    expect(getRoleWorkspaceLabel("analyst")).toBe("Analyst workspace");
    expect(getRoleWorkspaceLabel("risk_approver")).toBe("Risk approver workspace");
    expect(getRoleWorkspaceLabel("viewer")).toBe("Viewer read-only");
    // No duplicate paths in the global navigation definition.
    const paths = menuItems.map((item) => item.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("wires the role-aware menu into sidebar, topbar and command palette", () => {
    const sidebar = read("src/components/layout/sidebar.tsx");
    const topbar = read("src/components/layout/topbar.tsx");
    const palette = read("src/components/keyboard-shortcuts.tsx");
    expect(sidebar).toContain("getMenuItemsForRole(user?.role)");
    expect(sidebar).toContain('data-testid="sidebar-workspace-role"');
    expect(sidebar).toContain("getSectionLabel(section)");
    expect(topbar).toContain('data-testid="topbar-workspace-role"');
    expect(topbar).toContain('const canCreateStrategy = user?.role === "admin" || user?.role === "trader"');
    expect(topbar).not.toContain('href="/strategies"');
    expect(topbar).not.toContain('href="/testing"');
    expect(topbar).not.toContain('href="/readiness"');
    expect(palette).toContain("buildCommandsForRole(user?.role)");
    expect(palette).not.toContain("const commands: Command[] = [...actionCommands, ...navCommands]");
  });
});
