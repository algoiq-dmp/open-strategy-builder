import { MenuItem, MenuSection } from "@/types";

/**
 * Sidebar information architecture (Stage 2 — Strategy Creation Platform).
 *
 * Strategy Factory is focused on strategy creation, configuration, validation,
 * documentation and publishing preparation. Trading operations (positions,
 * portfolio, orders, execution, live monitoring, RMS, trade journal, alerts)
 * are owned by Kuber Alpha and are intentionally absent from this navigation.
 *
 * The Factory group is the primary workflow: home, Strategy Bank, build,
 * test/validate and Kuber Alpha readiness. Low-frequency tools are grouped
 * separately and collapsed by default.
 */
export const menuItems: MenuItem[] = [
  // ── Factory: the core strategy lifecycle ────────────────────────────────
  { id: "dashboard", label: "Dashboard", icon: "dashboard", path: "/dashboard", section: "Factory" },
  { id: "strategies", label: "Strategy Bank", icon: "strategies", path: "/strategies", section: "Factory" },
  { id: "builder", label: "Strategy Builder", icon: "wand", path: "/builder", section: "Factory" },
  { id: "testing", label: "Test & Validate", icon: "testing", path: "/testing", section: "Factory" },
  { id: "readiness", label: "Kuber Alpha Readiness", icon: "readiness", path: "/readiness", section: "Factory" },

  // ── Build: alternate authoring modes and reusable building blocks ───────
  { id: "ai-builder", label: "AI Strategy Builder", icon: "ai-builder", path: "/ai-builder", section: "Build" },
  { id: "external-sources", label: "External Sources", icon: "external-sources", path: "/external-sources", section: "Build" },
  { id: "rule-templates", label: "Rule Templates", icon: "rule-templates", path: "/rule-templates", section: "Build" },
  { id: "templates", label: "Templates", icon: "templates", path: "/templates", section: "Build" },
  { id: "library", label: "Strategy Library", icon: "library", path: "/library", section: "Build" },
  { id: "knowledge", label: "Knowledge Base", icon: "knowledge", path: "/knowledge", section: "Build" },
  { id: "compare", label: "Compare Strategies", icon: "compare", path: "/compare", section: "Build" },

  // ── Validate: compilation, synthetic backtests and package import ───────
  { id: "compiler", label: "Strategy Compiler", icon: "compiler", path: "/compiler/sessions", section: "Validate" },
  { id: "backtest", label: "Backtesting", icon: "backtest", path: "/backtest", section: "Validate" },
  { id: "import", label: "Import Package", icon: "import", path: "/import", section: "Validate" },

  // ── Connectivity & Documentation ────────────────────────────────────────
  { id: "connectivity", label: "Engine Connectivity", icon: "monitoring", path: "/connectivity", section: "Connectivity" },
  { id: "docs", label: "Documentation", icon: "docs", path: "/docs", section: "Connectivity" },

  // ── Manage (collapsed) ──────────────────────────────────────────────────
  { id: "versions", label: "Version History", icon: "versions", path: "/versions", section: "Manage" },
  { id: "adjustments", label: "Adjustment Studio", icon: "adjustments", path: "/adjustments", section: "Manage" },
  { id: "settings", label: "Settings", icon: "settings", path: "/settings", section: "Manage" },
  { id: "admin", label: "Administration", icon: "admin", path: "/admin", section: "Manage" },
];

export const sectionsInOrder: MenuSection[] = [
  "Factory",
  "Build",
  "Validate",
  "Connectivity",
  "Manage",
];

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
