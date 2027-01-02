import { MenuItem, MenuSection } from "@/types";

/**
 * Role-aware sidebar information architecture (Stage 2 - Strategy Creation Platform).
 *
 * Strategy Factory is focused on strategy creation, configuration, validation,
 * documentation and publishing preparation. Trading operations (positions,
 * portfolio, orders, execution, live monitoring, RMS, trade journal, alerts)
 * are owned by Kuber Alpha and are intentionally absent from this navigation.
 *
 * Every item declares the roles that should see it. Admin-only operational
 * tabs (Administration, Users, Roles, Engine Connectivity) are kept separate
 * from authoring/analyst tabs so admin and normal user logins have clearly
 * different navigation. `getMenuItemsForRole` is the single role filter used by
 * the sidebar, command palette and tests.
 */

const ALL_ROLES = ["admin", "risk_approver", "trader", "analyst", "viewer"];
const AUTHOR_ROLES = ["admin", "trader"];
const REVIEW_ROLES = ["admin", "risk_approver", "trader", "analyst"];

export const menuItems: MenuItem[] = [
  // ---- Factory: the core strategy lifecycle ----
  { id: "dashboard", label: "Dashboard", icon: "dashboard", path: "/dashboard", section: "Factory", roles: ALL_ROLES },
  { id: "strategies", label: "Strategy Bank", icon: "strategies", path: "/strategies", section: "Factory", roles: ALL_ROLES },
  { id: "builder", label: "Strategy Builder", icon: "wand", path: "/builder", section: "Factory", roles: AUTHOR_ROLES },
  { id: "testing", label: "Test & Validate", icon: "testing", path: "/testing", section: "Factory", roles: ALL_ROLES },
  { id: "readiness", label: "Kuber Alpha Readiness", icon: "readiness", path: "/readiness", section: "Factory", roles: ALL_ROLES },

  // ---- Build: authoring modes and reusable building blocks ----
  { id: "ai-builder", label: "AI Strategy Builder", icon: "ai-builder", path: "/ai-builder", section: "Build", roles: ["admin", "trader", "analyst"] },
  { id: "external-sources", label: "External Sources", icon: "external-sources", path: "/external-sources", section: "Build", roles: AUTHOR_ROLES },
  { id: "rule-templates", label: "Risk Templates", icon: "rule-templates", path: "/rule-templates", section: "Build", roles: AUTHOR_ROLES },
  { id: "templates", label: "Legacy Templates", icon: "templates", path: "/templates", section: "Build", roles: AUTHOR_ROLES, sidebarHidden: true },

  // ---- Validate: compilation, synthetic backtests and package import ----
  { id: "compiler", label: "Strategy Compiler", icon: "compiler", path: "/compiler/sessions", section: "Validate", roles: AUTHOR_ROLES },
  { id: "backtest", label: "Backtesting", icon: "backtest", path: "/backtest", section: "Validate", roles: ["admin", "trader", "analyst"] },
  { id: "import", label: "Import Package", icon: "import", path: "/import", section: "Validate", roles: AUTHOR_ROLES },

  // ---- Reference: read-only catalogue and documentation ----
  { id: "library", label: "Strategy Library", icon: "library", path: "/library", section: "Reference", roles: ALL_ROLES },
  { id: "knowledge", label: "Knowledge Base", icon: "knowledge", path: "/knowledge", section: "Reference", roles: ALL_ROLES },
  { id: "compare", label: "Compare Strategies", icon: "compare", path: "/compare", section: "Reference", roles: REVIEW_ROLES },
  { id: "docs", label: "Documentation", icon: "docs", path: "/docs", section: "Reference", roles: ALL_ROLES },

  // ---- Connectivity: platform/admin operations ----
  { id: "connectivity", label: "Engine Connectivity", icon: "monitoring", path: "/connectivity", section: "Connectivity", roles: ["admin"] },

  // ---- Manage: low-frequency strategy/account maintenance ----
  { id: "versions", label: "Version History", icon: "versions", path: "/versions", section: "Manage", roles: AUTHOR_ROLES },
  { id: "adjustments", label: "Adjustments", icon: "adjustments", path: "/adjustments", section: "Manage", roles: AUTHOR_ROLES },
  { id: "settings", label: "Settings", icon: "settings", path: "/settings", section: "Manage", roles: ALL_ROLES, sidebarHidden: true },

  // ---- Administration: admin-only tabs ----
  { id: "admin", label: "Administration Overview", icon: "admin", path: "/admin", section: "Administration", roles: ["admin"] },
  { id: "admin-users", label: "Users", icon: "admin", path: "/admin/users", section: "Administration", roles: ["admin"] },
  { id: "admin-roles", label: "Roles", icon: "admin", path: "/admin/roles", section: "Administration", roles: ["admin"] },
];

export const sectionsInOrder: MenuSection[] = [
  "Factory",
  "Build",
  "Validate",
  "Reference",
  "Connectivity",
  "Manage",
  "Administration",
];

const SECTION_LABELS: Record<MenuSection, string> = {
  Factory: "Workspace",
  Build: "Author",
  Validate: "Validate",
  Reference: "Reference",
  Connectivity: "Connectivity",
  Manage: "Manage",
  Administration: "Administration",
};

const ROLE_WORKSPACE_LABELS: Record<string, string> = {
  admin: "Admin workspace",
  risk_approver: "Risk approver workspace",
  trader: "Trader workspace",
  analyst: "Analyst workspace",
  viewer: "Viewer read-only",
};

export function getSectionLabel(section: MenuSection): string {
  return SECTION_LABELS[section] ?? section;
}

export function getRoleWorkspaceLabel(role?: string | null): string {
  if (!role) return "Workspace";
  return ROLE_WORKSPACE_LABELS[role] ?? "Workspace";
}

/**
 * Single role-aware navigation filter. Unknown/not-yet-loaded sessions get the
 * least-privilege viewer menu rather than flashing admin/authoring items.
 */
export function getMenuItemsForRole(role?: string | null): MenuItem[] {
  const effectiveRole = role && ROLE_WORKSPACE_LABELS[role] ? role : "viewer";
  return menuItems.filter(
    (item) =>
      !item.sidebarHidden &&
      (!item.roles || item.roles.includes(effectiveRole)),
  );
}

export const wizardSteps = [
  { id: 1, title: "Strategy Family", subtitle: "Family & details", icon: "info", description: "Select strategy family, name, and metadata" },
  { id: 2, title: "Leg Builder", subtitle: "Universal leg builder", icon: "layers", description: "Configure unlimited option legs" },
  { id: 3, title: "Entry Rules", subtitle: "Visual rule builder", icon: "log-in", description: "Build entry conditions visually" },
  { id: 4, title: "Strike", subtitle: "Strike selection", icon: "target", description: "Configure strike selection logic" },
  { id: 5, title: "Hedge", subtitle: "Hedge configuration", icon: "shield", description: "Set up hedging rules" },
  { id: 6, title: "Adjustments", subtitle: "Adjustment studio", icon: "sliders", description: "Configure adjustment templates" },
  { id: 7, title: "Risk Rules", subtitle: "Risk controls", icon: "octagon", description: "Stop loss, position sizing, portfolio rules" },
  { id: 8, title: "Exit", subtitle: "Exit rules", icon: "log-out", description: "Define exit conditions" },
  { id: 9, title: "Trade Journal", subtitle: "Journal config", icon: "book", description: "Set up trade journal template" },
  { id: 10, title: "Strategy Generator", subtitle: "Generate outputs", icon: "file-text", description: "Validate and generate strategy definition package" },
];
