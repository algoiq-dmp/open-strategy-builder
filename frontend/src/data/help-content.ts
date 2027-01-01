import type { HelpArticle, HelpCategory } from "./help-types";
import { pageHelpArticles } from "./help-page-articles";
import { pageHelpDetails } from "./help-page-details";

export type { HelpArticle, HelpCategory, HelpSection } from "./help-types";

export const categoryLabels: Record<HelpCategory, string> = {
  "getting-started": "Getting Started",
  builder: "Strategy Builder",
  ai: "AI Strategy Builder",
  external: "External Sources & Rules",
  strategies: "Strategies",
  templates: "Templates & Library",
  compiler: "Compiling & Execution",
  versions: "Versions & Audit",
  platform: "Platform Pages",
  admin: "Admin",
  concepts: "Concepts",
};

export const categoryIcons: Record<HelpCategory, string> = {
  "getting-started": "🚀",
  builder: "🔧",
  ai: "🤖",
  external: "🔌",
  strategies: "📋",
  templates: "📁",
  compiler: "⚙️",
  versions: "📜",
  platform: "🖥️",
  admin: "🛡️",
  concepts: "🧠",
};

/**
 * Every category shown in the help panel, in display order. Must list ALL
 * HelpCategory values — a category missing here hides its articles from the
 * panel's home view (the `platform` category was hidden this way before).
 */
export const helpCategories: HelpCategory[] = [
  "getting-started",
  "builder",
  "ai",
  "external",
  "strategies",
  "templates",
  "compiler",
  "versions",
  "platform",
  "admin",
  "concepts",
];

const baseHelpArticles: HelpArticle[] = [
  // ===== GETTING STARTED =====
  {
    id: "getting-started",
    title: "Getting Started with OSF",
    category: "getting-started",
    order: 1,
    keywords: ["overview", "welcome", "start", "introduction", "platform"],
    relatedTopics: ["navigation", "keyboard-shortcuts", "builder-overview"],
    sections: [
      {
        heading: "Welcome to Strategy Factory",
        body: "Strategy Factory (OSF) is the authoring, validation, AI and external-source workspace for algorithmic options strategies. It is integrated with Kuber Alpha, which owns the canonical registry, approval-bound lifecycle, risk engine, runtime host, audit trail and block/paper execution boundary. Strategy Factory never enables live trading by itself and live trading is not authorised until the management authorization gate is signed.",
      },
      {
        heading: "Quick Start",
        body: "Create or import a strategy in one of three modes: **Manual** (10-step Builder), **AI Strategy Builder** (conversational with validation/approval), or **External Source** (connect a provider, configure a reusable rule template once, map strategies). Save, validate, compile/export, then deploy or test in Kuber Alpha on a paper/simulated venue with explicit approval and hash checks.",
      },
      {
        heading: "Offline and cached data",
        body: "If the backend is temporarily unavailable, read-only views may fall back to cached data and show an explicit cached/offline banner instead of inventing figures. Mutations require the API. Live market data is read-only from the Lakshmi Algo WebSocket feed with Surya instrument metadata; it is not an order path.",
      },
    ],
  },
  {
    id: "navigation",
    title: "Navigation",
    category: "getting-started",
    order: 2,
    keywords: ["sidebar", "menu", "pages", "navigate", "layout", "topbar"],
    relatedTopics: ["getting-started", "keyboard-shortcuts"],
    sections: [
      {
        heading: "Sidebar",
        body: "The sidebar is organised into five groups: **Factory** (Dashboard, Strategy Bank, Strategy Builder, Test & Validate, Kuber Alpha Readiness), **Build** (AI Strategy Builder, External Sources, Rule Templates, Templates, Strategy Library, Knowledge Base, Compare Strategies), **Validate** (Strategy Compiler, Backtesting, Import Package), **Connectivity** (Engine Connectivity, Documentation) and **Manage** (Version History, Adjustment Studio, Settings, Administration - visible to admins). Trading operations (positions, portfolio, orders, execution, monitoring, trade journal, alerts, reports) are owned by Kuber Alpha and are not part of Strategy Factory navigation. Use `/` focus to search the sidebar and `Esc` to clear; the active route is highlighted with a gold accent bar.",
      },
      {
        heading: "Topbar and page headers",
        body: "The topbar carries breadcrumbs, the command-palette trigger (`Ctrl+K`), the environment badge, theme toggle and account menu (including **Help for this page** and **Keyboard shortcuts**). Engine connectivity (read-only Lakshmi status, DXCC engine live status, preserved Vega documentation) is on `/connectivity` rather than in the topbar. Each page title has an inline `?` help trigger, and the floating `?` opens the Help panel on the article for the current route.",
      },
      {
        heading: "Help and Documentation",
        body: "Help (`?`) contains short, task-focused articles with fuzzy search across all categories; Documentation (`/docs`) contains long-form guides, architecture, integration and operations references. Both ship with the app and require no network call. Content of this help file is guarded by tests so new app routes cannot be added without a help mapping.",
      },
    ],
  },
  {
    id: "keyboard-shortcuts",
    title: "Keyboard Shortcuts",
    category: "getting-started",
    order: 3,
    keywords: ["shortcuts", "hotkeys", "keys", "keyboard", "command palette"],
    relatedTopics: ["navigation", "getting-started"],
    sections: [
      {
        heading: "Command Palette",
        body: "Press Ctrl+K (Windows) or Cmd+K (Mac) to open the command palette. It lists every application destination derived from the same menu configuration as the sidebar, plus actions (new strategy, save, theme toggle, help). Type part of a page name, strategy name or action to filter; press Enter to open the highlighted item and Esc to close.",
      },
      {
        heading: "Save",
        body: "Press Ctrl+S (Cmd+S on Mac) to save the current strategy in the Builder. This works on any builder step.",
      },
      {
        heading: "Escape",
        body: "Press Escape to close dialogs, modals, the command palette, and the help panel.",
      },
      {
        heading: "Help and navigation keys",
        body: "Press `?` (outside a text field) or use **Help for this page** in the account menu to open the Help panel. In the Builder use the arrow keys / bracket keys to move between steps when not typing in a field, and `Ctrl+S` to save. The `/` key focuses the sidebar search; `Enter` opens the first matching destination.",
      },
    ],
  },

  // ===== BUILDER =====
  {
    id: "builder-overview",
    title: "Builder Overview",
    category: "builder",
    order: 1,
    keywords: ["wizard", "steps", "workflow", "create", "strategy builder"],
    relatedTopics: ["family-selection", "leg-builder", "outputs"],
    sections: [
      {
        heading: "The 10-Step Builder",
        body: "The Strategy Builder guides you through 10 steps to create a complete options strategy. Each step focuses on a specific aspect of strategy configuration. Steps are: 1) Family Selection, 2) Leg Builder, 3) Entry Rules, 4) Strike Configuration, 5) Hedging, 6) Adjustments, 7) Risk Rules, 8) Exit Strategies, 9) Journal, 10) Outputs.",
      },
      {
        heading: "Navigation",
        body: "Use the step indicator at the top to see your progress and jump between steps. Arrow keys (left/right) navigate between steps when a step is not editing a text field. Each step auto-saves your changes.",
      },
      {
        heading: "Saving",
        body: "Strategies are saved automatically as you move through steps. Press Ctrl+S to save manually. The strategy name is set in the first step and can be changed later.",
      },
    ],
  },
  {
    id: "family-selection",
    title: "Family Selection",
    category: "builder",
    order: 2,
    keywords: ["family", "strategy type", "straddle", "strangle", "iron condor", "butterfly"],
    relatedTopics: ["builder-overview", "leg-builder", "strategy-families"],
    sections: [
      {
        heading: "Choosing a Strategy Family",
        body: "The first step selects the options strategy family. Available families include: Short Straddle, Short Strangle, Long Straddle, Long Strangle, Iron Fly, Iron Condor, Butterfly, Calendar Spread, Ratio Spread, Diagonal Spread, and Custom Multi-Leg. Each family comes with pre-configured default legs.",
      },
      {
        heading: "How to Choose",
        body: "Short premium strategies (Short Straddle/Strangle, Iron Condor) profit from range-bound markets. Long premium strategies (Long Straddle/Strangle) profit from large moves. Complex strategies (Butterfly, Calendar) target specific volatility scenarios. Select the family that matches your market outlook.",
      },
      {
        heading: "Family Details",
        body: "Click on any family to see its description, typical use case, market outlook, and default leg configuration. The right panel shows the payoff diagram and risk profile for the selected family.",
      },
    ],
  },
  {
    id: "leg-builder",
    title: "Leg Builder",
    category: "builder",
    order: 3,
    keywords: ["legs", "options", "strikes", "quantity", "ratio", "option leg"],
    relatedTopics: ["family-selection", "strike-config", "strategy-families"],
    sections: [
      {
        heading: "Configuring Option Legs",
        body: "Each strategy consists of one or more option legs. For each leg, configure: action (Buy/Sell), side (CE/PE), strike method, strike distance, quantity, lot ratio, and per-leg settings like hedge, adjustment, independent stop, and independent exit.",
      },
      {
        heading: "Strike Methods",
        body: "Choose how strikes are determined: ATM (At-The-Money), ITM (In-The-Money), OTM (Out-of-The-Money), Delta-based, Premium-based, Expected Move, Probability-based, AI-suggested, Fixed Price, or Target Credit. Each method calculates strikes differently.",
      },
      {
        heading: "Adding and Removing Legs",
        body: "For custom strategies, add new legs using the 'Add Leg' button. Remove legs using the trash icon. The leg number indicates execution order. Each leg can be enabled or disabled without deletion.",
      },
    ],
  },
  {
    id: "entry-rules",
    title: "Entry Rules",
    category: "builder",
    order: 4,
    keywords: ["entry", "conditions", "trigger", "signal", "enter"],
    relatedTopics: ["leg-builder", "risk-rules", "exit-strategies"],
    sections: [
      {
        heading: "Setting Entry Conditions",
        body: "Define the conditions that must be met before the strategy enters a position. Supported deterministic entry categories are: Price, Time, Premium, Greeks, Indicator, and Volatility. Probability and AI are configured as strike/leg parameters (strike method, leg probability, AI-enabled leg settings) — they are not entry-rule categories.",
      },
      {
        heading: "Rule Operators",
        body: "Combine multiple rules using AND (all must be true), OR (any one must be true), or NOT (negate a condition). This allows building complex entry logic like 'enter when IV > 30 AND NIFTY is above 24000'.",
      },
      {
        heading: "Example Rules",
        body: "Common entry rules include: 'Premium reaches target level', 'Delta reaches threshold', 'VIX above/below certain level', 'Time until expiry', 'Technical indicator crossover', 'Expected move exceeded'.",
      },
    ],
  },
  {
    id: "strike-config",
    title: "Strike Configuration",
    category: "builder",
    order: 5,
    keywords: ["strike", "price", "atm", "otm", "itm", "delta", "premium"],
    relatedTopics: ["leg-builder", "hedging", "strategy-families"],
    sections: [
      {
        heading: "Per-Leg Strike Targeting",
        body: "Configure strike selection per leg or for groups of legs. Targeting modes include: Individual Leg, Selected Legs, All CE, All PE, Highest Delta, Lowest Premium, Hedge Legs, Sell Legs, Buy Legs, or Entire Portfolio.",
      },
      {
        heading: "Strike Distance",
        body: "For OTM/ITM strikes, set the distance from the current price. Distance can be fixed points, percentage, premium amount, delta value, expected move percentage, IV-based, ATR-based, or AI-optimized.",
      },
      {
        heading: "Advanced Parameters",
        body: "Each leg can have per-leg parameters like target delta (for delta-based strikes), target premium, probability target, expected move reference, AI optimization toggle, fixed price, or target credit amount.",
      },
    ],
  },
  {
    id: "hedging",
    title: "Hedging",
    category: "builder",
    order: 6,
    keywords: ["hedge", "protection", "risk", "delta neutral", "portfolio"],
    relatedTopics: ["strike-config", "risk-rules", "adjustments-concept"],
    sections: [
      {
        heading: "Hedging Strategies",
        body: "Configure how the strategy hedges its risk. Options include: No Hedge, Leg-wise (hedge each leg independently), Portfolio (hedge entire position), Dynamic, Delta-based, Gamma-based, Premium-based, Expected Move, Wing hedge, or AI-optimized.",
      },
      {
        heading: "Per-Leg Targeting",
        body: "Use the Target Selector to apply hedge settings to specific legs or groups. Common patterns: hedge only sell legs, hedge high-delta legs, or hedge the entire portfolio.",
      },
      {
        heading: "Dynamic Hedging",
        body: "Dynamic hedging continuously adjusts hedges based on market movements. Configure re-hedge thresholds and frequency to balance protection against transaction costs.",
      },
    ],
  },
  {
    id: "adjustments-concept",
    title: "Adjustments",
    category: "builder",
    order: 7,
    keywords: ["adjust", "roll", "rebalance", "adjustment rules"],
    relatedTopics: ["hedging", "risk-rules", "exit-strategies"],
    sections: [
      {
        heading: "Adjustment Rules",
        body: "Define rules for adjusting the strategy when certain conditions are met. Adjustment types include: Price-based, Delta Neutral, Gamma Neutral, Premium-based, Time-based, Leg adjustment, Roll, Re-hedge, Expiry, and AI-suggested.",
      },
      {
        heading: "Drag-and-Drop Ordering",
        body: "Adjustments execute in order. Use drag-and-drop (grip handle) to reorder adjustments. Each adjustment can be enabled/disabled independently.",
      },
      {
        heading: "Common Adjustments",
        body: "Typical adjustments include: rolling a leg to a further expiry when premium decays, adding a hedge leg when delta exceeds threshold, or closing a leg early to lock profits.",
      },
    ],
  },
  {
    id: "risk-rules",
    title: "Risk Rules",
    category: "builder",
    order: 8,
    keywords: ["risk", "stop loss", "max loss", "drawdown", "greeks limits"],
    relatedTopics: ["hedging", "adjustments-concept", "exit-strategies"],
    sections: [
      {
        heading: "Risk Management",
        body: "Define risk parameters including maximum loss limits, drawdown thresholds, Greek exposure limits, position sizing rules, and emergency stop conditions. These rules protect the strategy from adverse market movements.",
      },
      {
        heading: "Stop Loss Types",
        body: "Configure stop losses by: Combined Premium (total premium paid/received), Per-Leg Premium, ATR (Average True Range), VWAP, EMA/SMA crossover, SuperTrend, Delta, Gamma, Theta, Portfolio-level, Emergency, or Dynamic. Each stop has a configurable value.",
      },
      {
        heading: "Position Sizing",
        body: "Set position units as Lots, Capital percentage, Margin percentage, Risk percentage, Portfolio percentage, Confidence-based, or AI-recommended. Position sizing determines how much capital each trade uses.",
      },
    ],
  },
  {
    id: "exit-strategies",
    title: "Exit Strategies",
    category: "builder",
    order: 9,
    keywords: ["exit", "target", "profit", "trailing", "time exit", "partial"],
    relatedTopics: ["risk-rules", "entry-rules", "outputs"],
    sections: [
      {
        heading: "Exit Configuration",
        body: "Define how and when the strategy exits positions. Exit types include: Target Points, Target Percentage, Premium target, Theta Capture (% of theta decay), IV Crush, Time-based (close at specific time), Trailing stop, Partial exits, or AI-optimized.",
      },
      {
        heading: "Per-Leg Exits",
        body: "Each leg can have independent exit settings. Use the Target Selector to apply different exit rules to individual legs or groups. For example, take profit on long legs early while letting short legs run.",
      },
      {
        heading: "Partial Exits",
        body: "Configure partial exit rules to scale out of positions. Define tranches with different target levels and quantities. Example: exit 50% at 50% of target, 30% at 75%, and 20% at full target.",
      },
    ],
  },
  {
    id: "journal",
    title: "Journal",
    category: "builder",
    order: 10,
    keywords: ["journal", "notes", "annotations", "trade log"],
    relatedTopics: ["builder-overview", "outputs"],
    sections: [
      {
        heading: "Trade Journal",
        body: "Add notes and annotations to your strategy in the Journal step. Document your rationale, market context, risk assessment, and any other information relevant to the strategy. This information is included in the strategy package export.",
      },
      {
        heading: "What to Record",
        body: "Consider recording: market conditions at creation, expected move catalysts, volatility context, confidence level, alternative strategies considered, and specific risk concerns.",
      },
    ],
  },
  {
    id: "outputs",
    title: "Outputs & Export",
    category: "builder",
    order: 11,
    keywords: ["export", "download", "package", "compile", "pdf", "zip"],
    relatedTopics: ["builder-overview", "compiler"],
    sections: [
      {
        heading: "Export Options",
        body: "The final step offers multiple export options: Download Package (ZIP with all documentation), Download PDF, Copy to Clipboard, and Compile Strategy. The Compile button generates executable strategy code.",
      },
      {
        heading: "Compiling",
        body: "Click 'Compile Strategy' to generate validation results and execution artifacts. The compiler checks your strategy for errors and warnings, then produces an ExecutionObject that can be deployed. Results appear in the Compile Output section.",
      },
      {
        heading: "Strategy Package",
        body: "The generated package includes: Strategy overview, Leg configuration, Entry/Exit rules, Risk parameters, Adjustments, and execution code. Use the ZIP download for a complete portable package.",
      },
    ],
  },

  // ===== STRATEGIES =====
  {
    id: "strategies",
    title: "Managing Strategies",
    category: "strategies",
    order: 1,
    keywords: ["list", "table", "manage", "sort", "filter"],
    relatedTopics: ["import-export"],
    sections: [
      {
        heading: "Strategies Page",
        body: "The Strategies page lists all saved strategies. View key details: name, family, status, legs, and last modified date. Use the search bar to filter strategies by name or family.",
      },
      {
        heading: "Drag-to-Reorder",
        body: "Drag strategies by the grip handle (six dots icon) on the left of each row to reorder the list. The order is persisted in your browser's local storage.",
      },
      {
        heading: "Export",
        body: "Export strategies as CSV or PDF using the buttons in the top-right of the page. The CSV export includes all strategy metadata. The PDF export generates a formatted report.",
      },
    ],
  },
  {
    id: "import-export",
    title: "Import & Export",
    category: "strategies",
    order: 2,
    keywords: ["import", "export", "csv", "pdf", "file", "download"],
    relatedTopics: ["strategies", "outputs"],
    sections: [
      {
        heading: "Importing Strategies",
        body: "Import strategies from the Builder using the Import button in the top-right. Supports importing .json strategy files that were previously exported.",
      },
      {
        heading: "Exporting Strategies",
        body: "From the Strategy Bank page, export individual strategies as PDF or the entire list as CSV. The Builder Outputs step downloads a complete strategy package (ZIP) with Markdown documents, JSON configurations and the brand vector cover. The Dashboard is a status/command deck and does not duplicate those exports.",
      },
    ],
  },

  // ===== TEMPLATES & LIBRARY =====
  {
    id: "templates",
    title: "Strategy Templates",
    category: "templates",
    order: 1,
    keywords: ["template", "starter", "preset", "example"],
    relatedTopics: ["library", "family-selection"],
    sections: [
      {
        heading: "Using Templates",
        body: "Templates provide pre-configured strategy blueprints that you can customize. Browse available templates, preview their configuration, and click to load them into the Builder for customization.",
      },
      {
        heading: "Template Categories",
        body: "Templates are organized by strategy family and use case. Common templates include: Basic Short Straddle, Iron Condor with Hedging, Bull Put Spread, Bear Call Spread, and custom community templates.",
      },
    ],
  },
  {
    id: "library",
    title: "Personal Library",
    category: "templates",
    order: 2,
    keywords: ["library", "saved", "personal", "favorites"],
    relatedTopics: ["templates", "strategies"],
    sections: [
      {
        heading: "Library Overview",
        body: "Your personal library stores strategies you've saved for reuse. Unlike templates (which are system-provided), library entries are your own saved configurations. Load them into the Builder to create variations.",
      },
      {
        heading: "Saving to Library",
        body: "From the Builder, you can save any strategy to your library for future use. Library entries retain all configuration including legs, rules, and risk settings.",
      },
    ],
  },

  // ===== COMPILING & EXECUTION =====
  {
    id: "compiler",
    title: "Strategy Compiler",
    category: "compiler",
    order: 1,
    keywords: ["compile", "validate", "errors", "warnings", "generate"],
    relatedTopics: ["outputs", "errors-debug"],
    sections: [
      {
        heading: "What the Compiler Does",
        body: "The compiler reads your strategy configuration, validates it for completeness and correctness, and generates executable code. It produces an ExecutionObject containing all the information needed to deploy the strategy.",
      },
      {
        heading: "Using the Compiler",
        body: "Click 'Compile Strategy' on the Outputs step (step 10) in the Builder. The compiler runs validation checks and displays any errors or warnings. If successful, it shows a summary of the ExecutionObject including strategy name, family, number of legs, hash, and compilation timestamp.",
      },
      {
        heading: "Validation Checks",
        body: "The compiler checks: all required fields are filled, leg configuration is valid, entry/exit rules are complete, risk parameters are within acceptable ranges, and no contradictory settings exist.",
      },
    ],
  },
  {
    id: "errors-debug",
    title: "Errors & Troubleshooting",
    category: "compiler",
    order: 3,
    keywords: ["error", "warning", "debug", "fix", "issue", "troubleshoot"],
    relatedTopics: ["compiler"],
    sections: [
      {
        heading: "Compiler Errors",
        body: "Compilation errors prevent the strategy from being executed. Common errors include: missing required fields, invalid leg configuration, incomplete rule definitions, and contradictory settings. Fix the highlighted issues and recompile.",
      },
      {
        heading: "Compiler Warnings",
        body: "Warnings indicate potential issues that don't prevent compilation but may affect strategy performance. Review warnings to optimize your strategy. Examples: wide strike distances, high leverage ratios, conflicting exit rules.",
      },
      {
        heading: "No Results",
        body: "If the backend is unavailable, compilation uses local validation only. Ensure all steps are complete and valid. Check the browser console for detailed error messages.",
      },
    ],
  },

  // ===== VERSIONS & AUDIT =====
  {
    id: "versions",
    title: "Version History",
    category: "versions",
    order: 1,
    keywords: ["version", "history", "changes", "revisions", "snapshot"],
    relatedTopics: ["audit-log"],
    sections: [
      {
        heading: "Version Tracking",
        body: "The Versions page shows the revision history of your strategies. Each time a strategy is saved, a new version is created. View the date, change summary, and strategy state for each version.",
      },
      {
        heading: "Comparing Versions",
        body: "Coming soon: Compare different versions of a strategy side-by-side to see what changed between revisions.",
      },
    ],
  },
  {
    id: "audit-log",
    title: "Audit Log",
    category: "versions",
    order: 2,
    keywords: ["audit", "log", "history", "changes", "activity"],
    relatedTopics: ["versions"],
    sections: [
      {
        heading: "Audit Trail",
        body: "The audit log records all actions performed on strategies including creation, modification, compilation, and deletion. Each entry shows the timestamp, user, action type, and details of the change.",
      },
      {
        heading: "Using the Audit Log",
        body: "Use the audit log for compliance, troubleshooting, and understanding how a strategy evolved. Filter by date range or action type to find specific events.",
      },
    ],
  },

  // ===== ADMIN =====
  {
    id: "user-management",
    title: "User Management",
    category: "admin",
    order: 1,
    keywords: ["users", "create", "delete", "activate", "deactivate"],
    relatedTopics: ["role-management"],
    sections: [
      {
        heading: "Managing Users",
        body: "The Admin > Users page allows administrators to create, view, activate/deactivate, and delete users. Each user has a name, email, role, and active status. New users receive a default password on creation.",
      },
      {
        heading: "User Actions",
        body: "Use the 'New User' button to create accounts. Toggle the active switch to enable or disable user access. Use the delete button to remove users (requires confirmation). The table shows all users with their current status.",
      },
    ],
  },
  {
    id: "role-management",
    title: "Roles & Permissions",
    category: "admin",
    order: 2,
    keywords: ["roles", "permissions", "access", "privileges", "rbac"],
    relatedTopics: ["user-management"],
    sections: [
      {
        heading: "Role System",
        body: "OSF uses a hierarchical role system with five built-in roles: Admin (full access), Risk Approver (independent maker-checker for Master Risk Governance approvals), Trader (create and manage strategies), Analyst (view and analyze), Viewer (read-only). Each role has a set of 21 permission flags covering all platform features.",
      },
      {
        heading: "Managing Roles",
        body: "The Admin > Roles page lets you create custom roles, edit existing roles, and delete roles. Configure granular permissions by toggling individual permission flags. The hierarchy is: Viewer < Analyst < Trader < Risk Approver < Admin.",
      },
      {
        heading: "Permission Flags",
        body: "Permissions cover: strategy CRUD, template access, library management, compilation, execution, user management, role management, settings, knowledge base, and more. A user's effective permissions are determined by their assigned role.",
      },
    ],
  },

  // ===== CONCEPTS =====
  {
    id: "strategy-families",
    title: "Strategy Families Explained",
    category: "concepts",
    order: 1,
    keywords: ["straddle", "strangle", "iron condor", "butterfly", "calendar", "ratio", "diagonal"],
    relatedTopics: ["family-selection", "leg-builder", "risk-management"],
    sections: [
      {
        heading: "Short Straddle",
        body: "Sell an ATM Call and ATM Put at the same strike. Profits from low volatility and range-bound markets. Maximum profit is the net premium received. Risk: unlimited loss on large moves in either direction.",
      },
      {
        heading: "Short Strangle",
        body: "Sell an OTM Call and OTM Put. Wider break-evens than a straddle, lower premium. Best for range-bound markets with expected low volatility.",
      },
      {
        heading: "Long Straddle / Long Strangle",
        body: "Buy both a Call and Put. Profits from large moves in either direction. Long straddle uses ATM strikes (higher premium), long strangle uses OTM strikes (lower premium).",
      },
      {
        heading: "Iron Condor",
        body: "Sell an OTM Put spread and OTM Call spread. Four legs total. Profits from range-bound markets with defined risk on both sides. Popular for earnings and expiry plays.",
      },
      {
        heading: "Iron Fly",
        body: "Sell an ATM Put and Call, buy wings. Similar to Iron Condor but centered ATM. Tighter break-evens, higher premium, but less room for error.",
      },
      {
        heading: "Butterfly",
        body: "Buy one lower strike, sell two middle strikes, buy one higher strike. Profits when the underlying is at the middle strike at expiry. Low risk, defined profit target.",
      },
      {
        heading: "Calendar Spread",
        body: "Sell a short-term option and buy a longer-term option at the same strike. Profits from time decay acceleration and volatility differences between expiries.",
      },
      {
        heading: "Ratio Spread",
        body: "Unequal number of bought and sold options. Example: buy 1 ATM option, sell 2 OTM options. Directional bias with enhanced premium collection but defined risk.",
      },
      {
        heading: "Diagonal Spread",
        body: "Different strikes and different expiries. Combines elements of calendar and vertical spreads. Flexible positioning for specific volatility and directional views.",
      },
    ],
  },
  {
    id: "greeks",
    title: "Options Greeks",
    category: "concepts",
    order: 2,
    keywords: ["delta", "gamma", "theta", "vega", "greeks", "risk"],
    relatedTopics: ["risk-management", "strategy-families"],
    sections: [
      {
        heading: "Delta",
        body: "Delta measures the rate of change of option price relative to the underlying asset price. Call deltas range from 0 to 1, Put deltas from -1 to 0. ATM options have ~0.5 delta. Delta is used for strike selection and position sizing.",
      },
      {
        heading: "Gamma",
        body: "Gamma measures the rate of change of delta. High gamma means delta changes rapidly as the underlying moves. ATM options have the highest gamma, especially near expiry. Gamma risk is critical for short premium strategies.",
      },
      {
        heading: "Theta",
        body: "Theta measures time decay - how much option value is lost per day. Sellers collect theta (positive theta), buyers pay theta (negative theta). Theta accelerates in the final weeks before expiry.",
      },
      {
        heading: "Vega",
        body: "Vega measures sensitivity to implied volatility changes. High vega means the option price is sensitive to IV changes. Long options have positive vega (benefit from IV increase), short options have negative vega.",
      },
    ],
  },
  {
    id: "risk-management",
    title: "Risk Management Concepts",
    category: "concepts",
    order: 3,
    keywords: ["risk", "capital", "drawdown", "max loss", "position sizing"],
    relatedTopics: ["risk-rules", "greeks", "strategy-families"],
    sections: [
      {
        heading: "Position Sizing",
        body: "Position sizing determines how much capital to allocate per trade. Common methods: fixed percentage of capital (e.g., 2% per trade), Kelly Criterion, volatility-based sizing, or equal risk allocation. Conservative sizing is key to long-term survival.",
      },
      {
        heading: "Maximum Loss",
        body: "Always define maximum acceptable loss before entering a trade. This can be a fixed amount, percentage of capital, or based on technical levels. For defined-risk strategies (Iron Condor, Butterfly), max loss is known upfront. For undefined-risk strategies (Straddle, Strangle), set explicit stop losses.",
      },
      {
        heading: "Drawdown Management",
        body: "Drawdown is the peak-to-trough decline in account value. Set maximum drawdown limits and reduce position sizes during drawdown periods. Common rule: reduce size by 50% after a 10% drawdown.",
      },
      {
        heading: "Diversification",
        body: "Spread risk across different underlyings, strategy types, and timeframes. Avoid over-concentration in a single market or strategy family. Correlation between positions should be monitored.",
      },
    ],
  },
  {
    id: "knowledge-usage",
    title: "Using the Knowledge Base",
    category: "concepts",
    order: 4,
    keywords: ["knowledge", "KB", "search", "learn", "reference", "documentation"],
    relatedTopics: ["getting-started", "builder-overview"],
    sections: [
      {
        heading: "Knowledge Base Overview",
        body: "The Knowledge Base (KB) contains 58+ comprehensive articles across 7 categories: Strategies, Architecture, Patterns, Rules, Lessons, Templates, and Mistakes. Use it as reference when building strategies, troubleshooting issues, or learning new concepts.",
      },
      {
        heading: "Searching",
        body: "Use Ctrl+K to focus the search bar on the Knowledge Base page. Search by title, content, or tags. Results are ranked by relevance and updated as you type. Click any article to view its full content.",
      },
      {
        heading: "Browsing by Category",
        body: "Browse articles by category using the sidebar tree. Expand/collapse each category to see its entries. The category badge shows the number of articles available. Categories span from strategy families to debugging guides.",
      },
      {
        heading: "Adding Entries",
        body: "Click '+ New Entry' to contribute your own knowledge. Entries support markdown formatting — use headings, code blocks, lists, and inline code. Tag entries for better discoverability.",
      },
    ],
  },
  {
    id: "builder-import",
    title: "Builder Import",
    category: "builder",
    order: 12,
    keywords: ["import", "load", "open", "file", "json"],
    relatedTopics: ["builder-overview", "import-export"],
    sections: [
      {
        heading: "Importing from Builder",
        body: "Use the Import button (top-right of the Builder) to load a previously exported strategy. Supports .json files generated by the Export button or the Outputs step ZIP download. The imported strategy populates all builder steps.",
      },
      {
        heading: "Supported Formats",
        body: "The Builder supports importing strategy JSON files that follow the OSF schema. The import validates the structure and warns about missing or unknown fields. Invalid files are rejected with an error message.",
      },
    ],
  },
  {
    id: "backtesting",
    title: "Backtesting Strategies",
    category: "compiler",
    order: 4,
    keywords: ["backtest", "history", "simulation", "performance", "trade"],
    relatedTopics: ["compiler", "errors-debug"],
    sections: [
      {
        heading: "Backtesting Overview",
        body: "The /backtest page runs your saved strategy through the backend deterministic synthetic option-path engine (labelled SYNTHETIC PATHS). Results come from configured assumptions, not historical market data; the engine reports win rate, drawdown, Sharpe/Sortino, profit factor, total fees and total slippage.",
      },
      {
        heading: "Running a Backtest",
        body: "Navigate to Validate -> Backtesting, select a saved strategy, choose a date range and costs, and click Run. The backend replays synthetic paths with commission (FLAT per lot per side or PERCENT of premium per side) and slippage (POINTS per unit or PERCENT of leg price) applied per leg on entry and exit, adverse to BUY/SELL, using a synthetic 50-unit lot. Stop-loss/target thresholds use net PnL after costs.",
      },
      {
        heading: "Interpreting Results",
        body: "Key metrics to review: Total P&L, Win Rate, Average Win/Loss, Maximum Drawdown, Sharpe Ratio, and Number of Trades. A positive Sharpe ratio (>1) with low drawdown indicates a robust strategy. Be aware of overfitting — past performance does not guarantee future results.",
      },
    ],
  },
  {
    id: "settings-guide",
    title: "Settings & Preferences",
    category: "getting-started",
    order: 4,
    keywords: ["settings", "preferences", "theme", "profile", "configure"],
    relatedTopics: ["getting-started", "keyboard-shortcuts"],
    sections: [
      {
        heading: "Theme Settings",
        body: "Toggle between Dark and Light themes using the sun/moon icon in the top bar. Your preference is saved and persists across sessions. The platform defaults to your system preference.",
      },
      {
        heading: "Profile Settings",
        body: "Update your display name, desk assignment, and notification preferences from the Settings page. Desk assignment helps organize strategies and reports by team.",
      },
      {
        heading: "Notification Preferences",
        body: "Configure which events trigger notifications: strategy status changes, compilation results, system alerts, and trade execution events.",
      },
    ],
  },

  // ===== PAGE HELP — every application page has a topic (see lib/help-topics.ts) =====
  {
    id: "dashboard",
    title: "Dashboard",
    category: "getting-started",
    order: 5,
    keywords: ["dashboard", "home", "overview", "kpi", "quick actions", "create strategy"],
    relatedTopics: ["ai-builder", "external-sources", "strategies"],
    sections: [
      {
        heading: "What the Dashboard shows",
        body: "The Dashboard is the Strategy Factory command deck: a six-tile KPI strip (strategies in bank, drafts, ready, tests approved, synced to Kuber Alpha, overall readiness), a 12-column main deck with the Strategy Bank preview and Kuber Alpha readiness panel, and a four-card workflow strip (Build, Test & Validate, Send to Kuber Alpha, Strategy Bank). All counts come from real API endpoints; nothing is invented.",
      },
      {
        heading: "Three ways to create a strategy",
        body: "- **External Source Strategy** — opens `/external-sources` (Mode 1: configure provider connection, catalog and reusable rule templates; runtime signals/execution are owned by Kuber Alpha).\n- **Build Strategy Manually** — opens `/builder?new=1` (Mode 2: the 10-step wizard).\n- **Build Strategy with AI** — opens `/ai-builder` (Mode 3: describe the idea in plain language).",
      },
      {
        heading: "Header, KPIs and panels",
        body: "The KPI strip summarises the strategy bank and readiness. The Strategy Bank preview lists the most recently updated strategies with readiness score, stage badge, last update and an Edit link. The Kuber Alpha readiness panel shows the overall 0–100 score, synced/queued/action counts and strategies not yet synced. Use the sidebar filter or Ctrl+K to jump anywhere.",
      },
      {
        heading: "When data is unavailable",
        body: "If the API is unreachable the dashboard shows explicit unavailable states and Retry actions instead of mock numbers. Backend health is mirrored in the sidebar footer; Engine Connectivity (/connectivity) shows read-only Lakshmi/DXCC status and preserved documentation.",
      },
      {
        heading: "Everyday workflow",
        body: "Create a strategy once (manual, AI or external), keep it in the Strategy Bank, run Test & Validate, then prepare and publish it from Kuber Alpha Readiness. Trading operations, positions, orders and live monitoring are handled entirely in Kuber Alpha.",
      },
    ],
  },
  {
    id: "docs-hub",
    title: "Documentation Hub",
    category: "getting-started",
    order: 6,
    keywords: ["docs", "documentation", "guides", "reference", "manual"],
    relatedTopics: ["getting-started", "navigation"],
    sections: [
      {
        heading: "In-app documentation",
        body: "`/docs` is the Documentation hub: sidebar with sections/topics and a reading pane. Selecting a topic opens `/docs/[slug]`. Content ships with the application — no external network call is needed.",
      },
      {
        heading: "Help vs Documentation",
        body: "Documentation holds long-form guides. The floating `?` button (and the `?` beside each page title) opens the **Help panel** on the article for the page you are currently on, so the shortest route to an answer is usually the title trigger.",
      },
      {
        heading: "Related",
        body: "Every page has a help topic — see the per-page list in `docs/HELP_COVERAGE_AUDIT.md`. The keyboard shortcut `?` opens the shortcuts sheet; `Ctrl+K` opens the command palette.",
      },
    ],
  },
  {
    id: "compare",
    title: "Comparing Strategies",
    category: "strategies",
    order: 3,
    keywords: ["compare", "side by side", "comparison", "versus"],
    relatedTopics: ["strategies", "versions"],
    sections: [
      {
        heading: "Side-by-side comparison",
        body: "Pick a strategy in each slot selector to compare them. Use the add/remove controls to change the number of slots. At least two saved strategies are required — otherwise an empty state explains what to do and links to the Strategies page.",
      },
      {
        heading: "What is compared",
        body: "For each selected strategy the page aligns family, status, legs, entry/exit and risk configuration from the saved strategy records so differences are visible in one screen.",
      },
      {
        heading: "When to use it",
        body: "Use Compare before deploying: two manual candidates against each other, or a manual design against an AI-created strategy before activating a rule template.",
      },
    ],
  },
  {
    id: "admin-overview",
    title: "Administration",
    category: "admin",
    order: 3,
    keywords: ["admin", "administration", "users", "roles", "audit", "rbac", "permissions"],
    relatedTopics: ["user-management", "role-management", "audit-log"],
    sections: [
      {
        heading: "What lives here",
        body: "Administration is the hub for **Users**, **Roles & Permissions** and platform overview. It is shown in the sidebar only to users with the `admin` role.",
      },
      {
        heading: "Role-based access control",
        body: "Roles are hierarchical: viewer < analyst < trader < admin. Every mutation endpoint is guarded on the server; hiding a button in the UI is only a convenience. Permission flags on custom roles refine access further — see **Roles & Permissions**.",
      },
      {
        heading: "Audit trail",
        body: "Privileged mutations are recorded in the audit log with action, actor, timestamp and entity. Strategy-specific history is also visible from the Strategies row action (Activity), and `/versions` shows configuration versions.",
      },
    ],
  },

  // ===== MODE 1 — EXTERNAL SOURCES =====
  {
    id: "external-sources",
    title: "External Sources (Mode 1)",
    category: "external",
    order: 1,
    keywords: ["external source", "provider", "aalap", "api key", "credentials", "webhook", "sync", "connect", "mode 1", "route a", "connector matrix", "source binding"],
    relatedTopics: ["external-sources-detail", "rule-templates", "kuber-alpha-readiness"],
    sections: [
      {
        heading: "What Mode 1 is",
        body: "Connect a strategy provider (for example Aalap), discover its strategies, configure Algo IQ risk rules **once** for each external strategy, and reuse that saved template for every later signal from the same strategy. You never rebuild or reconfigure the strategy for each signal — each independent entry just gets a new Strategy Instance ID.",
      },
      {
        heading: "Registering a source",
        body: "Name, provider, API base URL, auth type (API key, JWT login, OAuth2 client credentials, Basic, HMAC webhook, none), credentials and connector profile. Pick connector profile **Aalap** to use the documented Aalap endpoints, login (`x-bypass` key entered in the API key field), `STRATEGY_ENTRY` webhook (`X-Webhook-Secret` entered in the webhook secret field) and closed-signal polling automatically. Any other provider uses the declarative endpoint paths you enter below.",
      },
      {
        heading: "Credentials are write-only",
        body: "Secrets are sealed in the credential vault (AES-256-GCM, bound to the source row) and never returned by the API — only `sealed · key version · rotated` are shown. Rotate them with the rotate action; old key versions remain readable until rotation completes. Never put credentials in names, notes or signal payloads.",
      },
      {
        heading: "Test connection and sync",
        body: "**Test connection** calls the provider's health endpoint and verifies login where configured; the status badge shows Connected / Auth failed / Error / Disabled with the last error code and message. **Sync strategies** pulls the provider catalog by stable external strategy id (never by display name) into the Catalog tab. A sync never retires strategies simply absent from a response unless the catalog is configured as complete.",
      },
      {
        heading: "Webhook URL",
        body: "Each source has `/api/external-sources/<source-id>/webhook`. HMAC providers sign `<timestamp>.<raw body>` (headers `x-signature`, `x-timestamp`); the Aalap profile accepts the `X-Webhook-Secret` header. Unsigned or incorrectly signed requests are rejected with 401 and nothing is stored.",
      },
      {
        heading: "Enable, disable, delete",
        body: "Disabling stops the source accepting signals and polling but preserves all history. Deleting is refused (`409`) when the source already has signals or instances — disable it instead, because the history is audit evidence.",
      },
      {
        heading: "Route A binding and connector matrix",
        body: "Each source row shows a **Route A** badge derived from the non-secret Route A binding: **Route A not configured**, **Route A binding off**, **Route A paper test source** (PAPER test only and not a real provider connector) or **Route A bound**. Under it, the connector matrix label is honest about readiness: Aalap is **config only** (real credentials, PAPER webhook handshake and owner sign-off pending); Stock Options, Spread Watch and Delta Screener are **blocked on owner** (API/webhook contract, sample payloads, credentials and execution field mapping required); other providers use the declarative HTTP connector in config-only mode. Route A feature flags are OFF by default and enabling intake requires PAPER mode; configuring a binding never activates a strategy or sends orders.",
      },
    ],
  },
  {
    id: "external-sources-detail",
    title: "Source Catalog, Mappings & Signals",
    category: "external",
    order: 2,
    keywords: ["catalog", "mapping", "strategy mapping", "template binding", "source detail", "replay", "poll", "configure rules"],
    relatedTopics: ["external-sources", "rule-templates"],
    sections: [
      {
        heading: "Catalog tab",
        body: "The strategies discovered from the provider, keyed by their stable external strategy id. Each row shows the mapped rule template with a risk summary and offers **Configure rules** (create a rule template and bind it to this strategy in one action) or **Bind saved template** (reuse an existing template).",
      },
      {
        heading: "Why the mapping matters",
        body: "A signal is processed only when `source + external strategy → active rule template` exists. Without a live mapping the signal is stored and **held** (`HELD_NO_MAPPING`, failure code `MAPPING_NOT_FOUND` or `*_INACTIVE`) — the application never silently applies an incorrect template. Configure once, then replay the held signal.",
      },
      {
        heading: "Mappings tab",
        body: "Every bound template with **Edit rules** and **Deactivate**. Deactivating a mapping holds new entries until it is re-activated. A mapping cannot point at a DRAFT template, and rebinding an existing external trade reference to a different template is rejected.",
      },
      {
        heading: "Signals tab and polling",
        body: "The per-source signal list shows status, direction, held errors and a replay action. **Poll now** runs the provider poll — for the Aalap profile this reads the closed-signals feed as EXIT signals; entries normally arrive through the webhook. Re-polling identical data is idempotent (duplicate).",
      },
      {
        heading: "Editing the source",
        body: "Header actions edit metadata/settings, rotate credentials, enable/disable and delete. The credential status line shows key version and when it was last rotated.",
      },
      {
        heading: "Route A binding and connector matrix card",
        body: "Above the tabs, the **Route A binding & connector matrix (read-only)** card shows the non-secret source binding resolved from source settings (sourceId, sourceType, ownerSubLogin, strategy allowlist count, polling and paper test source flags, execution defaults) plus the connector matrix status and blocker for the provider. The binding is informational here; provider credentials stay sealed write-only. Use it to verify whether a source is ready for PAPER Route A intake or still config-only / blocked on its owner; all Route A flags remain OFF by default and no activation or order action exists on this card.",
      },
    ],
  },
  {
    id: "rule-templates",
    title: "Rule Templates",
    category: "external",
    order: 3,
    keywords: ["rule template", "risk rules", "configure once", "template versions", "execution policy", "activate", "deactivate", "mode 1"],
    relatedTopics: ["external-sources", "external-sources-detail", "risk-rules"],
    sections: [
      {
        heading: "What a rule template is",
        body: "The reusable Algo IQ configuration applied to every signal of one external strategy (Mode 1), to a manual strategy, or to an AI-created strategy. It has a unique code (for example `ALP-IV-SPREAD-001` or `AI-…-001`), a status and a configuration version. One vocabulary for all three creation modes.",
      },
      {
        heading: "Risk controls",
        body: "- Overall **stop loss**, **target** and **trailing stop loss**.\n- **Quantity multiplier**, **max lots per leg**, **max capital**, **maximum daily loss**, **maximum open positions**, **instrument allow-list**.\n- Per-leg stop/target, exit, re-entry and square-off rules.\nAt least one risk control is required; limits must be positive and are validated when the template is saved.",
      },
      {
        heading: "Execution policy",
        body: "Optional default order type **MARKET** or **LIMIT** applied to entry legs that do not already carry a provider order type (a provider-supplied order type always wins). The policy never invents a price — LIMIT requires the signal to provide a limit price, otherwise the instruction is skipped rather than guessed.",
      },
      {
        heading: "Status and lifecycle",
        body: "DRAFT → APPROVED → ACTIVE, with PAUSED / DISABLED / ARCHIVED. Only a live template can trade: a draft (for example a freshly approved AI strategy) must be activated first, and an inactive template holds signals (`*_INACTIVE`) instead of trading. Use **Activate** / **Deactivate** from the row actions.",
      },
      {
        heading: "Configuration history (versions)",
        body: "Every risk change bumps `configVersion` and appends an immutable snapshot; **Versions** opens the history. Instances keep the snapshot taken at entry, so editing a template never changes an open position. A metadata-only edit does not create a new version.",
      },
    ],
  },

  // ===== MODE 3 — AI STRATEGY BUILDER =====
  {
    id: "ai-builder",
    title: "AI Strategy Builder",
    category: "ai",
    order: 1,
    keywords: ["ai", "ai builder", "chat", "conversational", "natural language", "requirement", "clarify", "approve", "save", "mode 3"],
    relatedTopics: ["builder-overview", "rule-templates"],
    sections: [
      {
        heading: "Describe the idea in plain language",
        body: "Type a request — or pick one of the example prompts — such as: 'Create a NIFTY Iron Condor when IV percentile is above 70, maximum loss 25000.' The assistant extracts the 21 requirement fields, asks only for what is missing, and configures the **real** strategy fields. It is not a separate trading engine: the result is a normal, editable Algo IQ strategy.",
      },
      {
        heading: "Requirement panel (21 fields) with provenance",
        body: "Every field is labelled by source: **You** (you stated it), **AI suggestion** (proposed, editable — a suggestion never overrides a value you gave), **Default**, or **Missing**. Critical parameters such as expiry and maximum loss are always asked, never silently invented.",
      },
      {
        heading: "Clarifying questions",
        body: "The assistant asks one question at a time (shown in the strip above the composer). Answers are remembered, questions are not repeated, and you can change any parameter at any stage — each change creates a new configuration generation. Previous generations stay readable.",
      },
      {
        heading: "Interpreter and languages",
        body: "Each assistant reply states whether it came from the live LLM (`llm`) or the built-in deterministic parser (`local`). Without a configured LLM key the local parser handles the conversation and is labelled as such. Language selector: auto / English / Hindi / Gujarati — deep natural-language understanding needs the LLM key; the local parser is strongest in English.",
      },
      {
        heading: "Preview, validation and explanation",
        body: "The preview panel shows the structured configuration — legs (action, side, strike selection, expiry, lots), entry/exit rules, risk, capital and execution preferences — plus the deterministic validation: schema, instruments, expiry, leg structure, entry/exit conditions, risk configuration, lot/quantity limits and conflicting rules. **Backtesting is not executed here** and the page says so; no profitability or safety is claimed. **Ask AI to Explain** produces a plain-language explanation with assumptions, warnings and unresolved issues.",
      },
      {
        heading: "Approval and save",
        body: "**Approve & Create Strategy** records an approval against the exact configuration hash, then saves in one transaction: a `Strategy` (status DRAFT, creation mode AI_ASSISTED, builder-compatible), its first `StrategyVersion`, and a `StrategyRuleTemplate` with status APPROVED and its first version. Saving is idempotent and **never activates live trading** — the template must be activated and an execution transport configured first.",
      },
      {
        heading: "Reuse and editing",
        body: "A saved AI strategy appears on Strategies and Rule Templates and opens in the manual Builder (`/builder?id=…`) as a normal editable strategy — editing saves a new version. **Modify Strategy** returns focus to the composer, **Reject** records a rejection, **New conversation** starts over. The saved banner links to the strategy, the rule template and instances; creating a new conversation never deletes earlier ones.",
      },
    ],
  },

  // ===== KUBER ALPHA INTEGRATION & PLATFORM OPERATIONS =====
  {
    id: "kuber-alpha-integration",
    title: "Kuber Alpha Integration & Strategy Sync",
    category: "platform",
    order: 99,
    keywords: [
      "kuber alpha", "integration", "sync", "outbox", "import", "reconciliation", "lifecycle",
      "runtime ops", "kill switch", "service auth", "hmac", "readiness", "gate 4", "paper",
    ],
    relatedTopics: ["rule-templates", "docs-hub"],
    sections: [
      {
        heading: "Division of responsibility",
        body: "**Strategy Factory** owns authoring (manual Builder, AI Builder, External Sources), canonical definition export, backtest and strategy sync. **Kuber Alpha** owns the canonical registry, approval-bound 11-state lifecycle, runtime configuration versions, account locks, in-memory RMS, WAL/outbox, runtime host, kill switches, audit trail and the Vega order boundary. Strategy Factory does not send live orders; canonical strategies execute only through Kuber Alpha's lifecycle/runtime deployment path. Legacy ASTRA routes block Strategy Factory-imported configs with `LEGACY_ASTRA_EXECUTION_BLOCKED`.",
      },
      {
        heading: "Sync, import and lifecycle",
        body: "Saving a strategy can enqueue a `StrategySyncOutbox` row; the worker signs the canonical envelope request with service HMAC (T-18), sends it to Kuber Alpha `/api/v1/strategy-imports` with an idempotency key and retries transient failures with exponential backoff until `SENT`/`DEAD_LETTER`. Kuber Alpha validates the canonical envelope, stores an immutable definition copy + import request history, and starts the lifecycle at `IMPORTED`. Activation always requires explicit validate -> four-eyes approve (hash-bound) -> deploy/ready -> deploy/activate with account lock; importing never activates. `POST /api/v1/strategy-sync/reconcile` compares hashes/lifecycle/deployments without overwriting ACTIVE versions; legacy missing lifecycle rows can be repaired with the audited `backfill-lifecycle` endpoint (IMPORTED only).",
      },
      {
        heading: "Runtime safety and operations",
        body: "Kuber Alpha's Runtime Operations screen (`/strategies/runtime-ops`) shows host health, feed freshness, latency tiles, active deployments, accounts, alerts and L1-L4 kill switches. RMS checks run fail-closed before any order (account/runtime limits, daily loss, quantity/notional, session/calendar). The market calendar (NSE 2026 holidays + special sessions) fails closed for entries and allows risk-reducing exits; auto-suspend pauses/FAILs strategies on consecutive critical failures, daily-loss breaches or Vega outages with audit and alert. Kill switches L1/L2 block new risk, L3/L4 also stop/square off live instances; an unreadable registry fails closed with no side effects. Runtime config versions are immutable/audited and activate with the deployment.",
      },
      {
        heading: "Security and service identity",
        body: "Human APIs use JWT/RBAC and a global `/api` authentication gate. Service-to-service import/sync/runtime-event calls use HMAC-SHA256 over METHOD / PATH / sha256(body) / timestamp / nonce with a durable single-use nonce store (migration 016); a missing secret fails closed with 503. Tracked appsettings.json contains no secrets; local development credentials live only in ignored appsettings.Local.json/environment files. Login has a fixed-window rate limit and read-only/role gating is applied across operations screens. Production still requires vault/env injection, credential rotation, TLS/reverse proxy and optional mTLS.",
      },
      {
        heading: "Current readiness and limits",
        body: "The integration is complete for **paper/simulated/local test** use: functional matrix T-01...T-31 passed, Kuber Alpha and Strategy Factory test suites are green, a two-instance PostgreSQL migration/cutover drill passed, and live read-only probes verified service auth, sync drift 0, calendar, runtime ops and safety (0 active deployments/positions/orders; ASTRA 100-104 inactive). **Live trading is NOT authorised**: Gate 4 remains unsigned pending external credentials (Vega live/paper/TalkStrategy password, Aalap, KA Surya; readiness:live 4/6), a real broker paper account, D-U11 threshold tuning, production secret store/TLS, paging notification test, separate-host migration drill, live-signal certification and management sign-off. Backtests remain deterministic synthetic, not historical performance evidence.",
      },
    ],
  },
  {
    id: "strategy-testing",
    title: "Strategy Testing, Quality & Safety Framework",
    category: "platform",
    order: 20,
    keywords: ["testing", "quality", "safety", "loop prevention", "duplicate order", "health score", "morning checklist", "release approval", "reports", "master control", "bug"],
    relatedTopics: ["strategies", "kuber-alpha-integration"],
    sections: [
      {
        heading: "Six mandatory testing stages",
        body: "Every strategy is tested by an executable engine, not a checklist: **Stage 1 Configuration Validation**, **Stage 2 Functional Testing** (real rule evaluator, entry/exit, SL/target, partial exit, re-entry, quantity, signal-to-order mapping), **Stage 3 Scenario Testing** (trending, sideways, high volatility, spike, gap-up/down, low liquidity, market open/close, expiry day, fast premiums), **Stage 4 Loop Prevention & Execution Safety**, **Stage 5 Stress, Regression & Integration** (multi-strategy, high frequency, API disconnect, delayed data, broker rejection, partial fills, pending orders, restart, persistence failure, latency, repeatability), and **Stage 6 Documentation & Approval**. One-Click Test All runs all six stages and writes results to the database and the per-strategy report repository.",
      },
      {
        heading: "Loop prevention & execution safety",
        body: "A deterministic per-strategy safety state machine enforces signal deduplication, unique order idempotency keys, entry/exit locks, order-state validation, retry only after safe rejection/reconciliation, position mismatch detection, configurable cooldown, max orders/day, max order frequency, max retries, max quantity, circuit breaker freeze, stale/disconnected data blocks, stopped/disabled strategy blocks, deterministic signal priority (STOP_LOSS > EXIT > PARTIAL_EXIT > ADJUSTMENT > ENTRY) and restart snapshots. Risk-reducing exits (STOP_LOSS, EMERGENCY_EXIT, EXIT, PARTIAL_EXIT) bypass max-quantity, cooldown, stale/disconnected data, stopped/disabled/emergency-stop and circuit-breaker blocks so a position can always be reduced; position mismatch still blocks all actions until reconciled, and one exit-like order may be active at a time (exit lock). In Strategy Factory this engine is a server-side simulation/test gate; live execution and flatten remain Kuber Alpha's responsibility. See LOOP tests for repeated entries (100 ticks), broker timeout, repeated exits (50 ticks), system restart and simultaneous signals.",
      },
      {
        heading: "Individual safety configuration & daily morning checklist",
        body: "Every strategy owns its own safety configuration (max open positions, max entries, max orders/day, max quantity, max loss, max retries, cooldown, entry window, exit deadline, re-entry rule, duplicate protection, data freshness, order frequency, circuit breaker). The mandatory 20-item pre-market Daily Morning Health Check runs real probes: configuration, ID/version, market data connection + timestamp freshness, Kuber Alpha connectivity (`/api/health`) and Vega execution-boundary readiness verified read-only through Kuber Alpha `/api/v2/vega/status` (fail-closed `NOT_VERIFIED` when unavailable; Strategy Factory never calls Vega directly) and Lakshmi market-data connectivity, open positions and pending orders reconciliation, previous-day check, quantity/lot validation, risk limits, entry/exit validation, duplicate protection, loop-prevention self-test, trading time restrictions, emergency stop self-test, logs/alerts, unresolved critical bugs and approval status. Any critical failure keeps the strategy disabled and marks release BLOCKED; each failure shows reason, log, corrective action, responsible role.",
      },
      {
        heading: "Health score, bugs & automatic regression",
        body: "The strategy health score is weighted out of 100: Functional correctness 20, Execution safety 25, Scenario testing 15, Kuber Alpha & data connectivity 15, Regression stability 10, Latency & performance 10, Documentation compliance 5. Critical safety failures override the score (capped below 70 and live approval blocked). Failed critical/high test cases are automatically registered in the Bug Register; a bug cannot be marked RESOLVED until the original failed test and full regression suite pass again. Saving changes to entry/exit/risk/strike/quantity/legs/safety logic automatically identifies affected test cases and runs the safety regression suite; a new version/config never inherits previous approval.",
      },
      {
        heading: "Master Control, reports & release approvals",
        body: "`/testing` is the Master Control screen: Test All (bounded parallel concurrency), Morning Check All, Failed Strategies, Loop Detection, Bug Monitor, Report Centre, **Approval Centre (Pending / Approval given tabs, per-stage one-click approve and bulk give-approval buttons; success shows Approval given ?)** and Emergency Stop. `/testing/:strategyId` is the per-strategy dashboard with test history, module progress, failed cases, daily checklist, safety config editor, bug register, version test history and reports. Every first-time run creates **Strategy_Test_Report.pdf** and **Strategy_Test_Report.md** (24 mandatory sections), **Test_Cases.json**, execution logs and version history under `STR-.../Testing/First_Time_Testing/`; reports are immutable and versioned (old approved versions are never overwritten). Four release statuses: **BLOCKED**, **TESTING**, **PAPER APPROVED**, **LIVE APPROVED**. Live approval requires all critical tests passed, no open critical/high safety bugs, loop prevention and duplicate-order prevention verified, broker reconciliation verified, passing daily checklist, PDF+MD reports, developer sign-off, independent QA approval (different person) and authorised admin release approval. Passing tests never authorises live trading by itself — Gate 4 remains separate.",
      },
    ],
  },
];

// Page-specific articles are kept in a dedicated file so every application
// route has a detailed, maintainable help document. They override any older
// article with the same id.
const pageHelpIds = new Set(pageHelpArticles.map((article) => article.id));

/** Appends the page-by-page working playbook sections (one detailed help file per page). */
function withPageHelpDetails(article: HelpArticle): HelpArticle {
  const extra = pageHelpDetails[article.id];
  if (!extra || extra.length === 0) return article;
  const existingHeadings = new Set(article.sections.map((section) => section.heading));
  const additional = extra.filter((section) => !existingHeadings.has(section.heading));
  return { ...article, sections: [...article.sections, ...additional] };
}

export const helpArticles: HelpArticle[] = [
  ...baseHelpArticles.filter((article) => !pageHelpIds.has(article.id)),
  ...pageHelpArticles,
].map(withPageHelpDetails);

export function getArticleById(id: string): HelpArticle | undefined {
  return helpArticles.find((a) => a.id === id);
}

export function searchArticles(query: string): HelpArticle[] {
  const q = query.toLowerCase().trim();
  if (!q) return helpArticles;
  const exact = helpArticles.filter(
    (a) =>
      a.title.toLowerCase().includes(q) ||
      a.keywords.some((k) => k.includes(q)) ||
      a.sections.some((s) => s.heading.toLowerCase().includes(q) || s.body.toLowerCase().includes(q))
  );
  if (exact.length > 0) return exact;
  return fuzzySearchArticles(query);
}

export function getArticlesByCategory(category: HelpCategory): HelpArticle[] {
  return helpArticles.filter((a) => a.category === category).sort((a, b) => a.order - b.order);
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= m; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= n; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[m][n];
}

function fuzzyMatchWord(query: string, target: string, maxDist: number = 2): number {
  const words = target.toLowerCase().split(/\s+/);
  let bestScore = 0;

  for (const word of words) {
    if (word.length < 3) continue;
    const dist = levenshteinDistance(query, word);
    const maxLen = Math.max(query.length, word.length);
    const similarity = 1 - dist / maxLen;
    if (dist <= maxDist && similarity > bestScore) {
      bestScore = similarity;
    }
  }

  return bestScore;
}

export function fuzzySearchArticles(query: string): HelpArticle[] {
  const q = query.toLowerCase().trim();
  if (!q || q.length < 2) return [];

  const exactMatchIds = new Set(
    helpArticles
      .filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.keywords.some((k) => k.includes(q)) ||
          a.sections.some(
            (s) => s.heading.toLowerCase().includes(q) || s.body.toLowerCase().includes(q),
          ),
      )
      .map((a) => a.id),
  );

  if (exactMatchIds.size > 0) return [];

  const scored: { article: HelpArticle; score: number }[] = [];

  for (const article of helpArticles) {
    if (exactMatchIds.has(article.id)) continue;

    const titleScore = fuzzyMatchWord(q, article.title) * 1.5;
    const keywordScore = Math.max(
      0,
      ...article.keywords.map((k) => fuzzyMatchWord(q, k) * 1.2),
    );
    let sectionScore = 0;
    for (const s of article.sections) {
      const headingScore = fuzzyMatchWord(q, s.heading) * 1.1;
      const bodyScore = fuzzyMatchWord(q, s.body);
      sectionScore = Math.max(sectionScore, headingScore, bodyScore);
    }

    const totalScore = Math.max(titleScore, keywordScore, sectionScore);
    if (totalScore > 0.65) {
      scored.push({ article, score: totalScore });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.article);
}