import { MenuItem } from "@/types";

export const menuItems: MenuItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: "dashboard",
    path: "/dashboard",
  },
  {
    id: "builder",
    label: "Strategy Builder",
    icon: "builder",
    path: "/builder",
    badge: 1,
  },
  {
    id: "strategies",
    label: "My Strategies",
    icon: "strategies",
    path: "/strategies",
    badge: 12,
  },
  {
    id: "templates",
    label: "Templates",
    icon: "templates",
    path: "/templates",
  },
  {
    id: "library",
    label: "Institutional Library",
    icon: "library",
    path: "/library",
    children: [
      { id: "lib-strategies", label: "Strategy Library", icon: "strategies", path: "/library/strategies" },
      { id: "lib-components", label: "Component Library", icon: "templates", path: "/library/components" },
      { id: "lib-rules", label: "Rule Library", icon: "adjustments", path: "/library/rules" },
    ],
  },
  {
    id: "adjustments",
    label: "Adjustment Studio",
    icon: "adjustments",
    path: "/adjustments",
  },
  {
    id: "journal",
    label: "Trade Journal Templates",
    icon: "journal",
    path: "/journal-templates",
  },
  {
    id: "versions",
    label: "Version History",
    icon: "versions",
    path: "/versions",
  },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
    path: "/settings",
  },
  {
    id: "admin",
    label: "Administration",
    icon: "admin",
    path: "/admin",
  },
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
