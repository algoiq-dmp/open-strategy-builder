import type { HelpArticle } from "./help-types";

/**
 * Detailed per-page help files.
 *
 * Every application page (including dynamic detail pages) resolves to one of
 * these articles. The coverage test enforces a minimum level of detail so a
 * page cannot be shipped with a placeholder help entry.
 */
export const pageHelpArticles: HelpArticle[] = [
  // ===== GETTING STARTED / PUBLIC =====
  {
    id: "getting-started",
    title: "Getting Started with Strategy Factory",
    category: "getting-started",
    order: 1,
    keywords: ["overview", "welcome", "start", "workflow", "strategy bank", "kuber alpha"],
    relatedTopics: ["navigation", "dashboard", "builder-overview", "kuber-alpha-readiness"],
    sections: [
      {
        heading: "What Strategy Factory is for",
        body: "Strategy Factory is the authoring, testing and preparation workspace for algorithmic options strategies. You build a strategy here, keep every saved version in the **Strategy Bank**, run the safety test suite, and prepare the canonical definition for **Kuber Alpha**. Strategy Factory does not activate strategies or send orders to a broker; Kuber Alpha owns lifecycle approval, deployment, runtime controls and execution through Vega.",
      },
      {
        heading: "The four-step workflow",
        body: "1. **Build** — use the step-by-step Strategy Builder, the AI Strategy Builder, an External Source, or import a package. Do not start from a blank screen: pick the authoring path that fits the idea.\n2. **Test & Validate** — run the health and safety test suite, review release status, failures and the morning check, and fix blockers before handoff.\n3. **Prepare for Kuber Alpha** — open **Kuber Alpha Readiness**, review sync status and queue or retry the canonical import when needed.\n4. **Keep it in the Strategy Bank** — every saved strategy stays in your bank so you can edit, compare, re-test and reuse it later.",
      },
      {
        heading: "Three authoring modes plus import",
        body: "- **Manual Builder** (`/builder`) — full control over family, legs, entry rules, strikes, hedges, adjustments, risk, exits, journal and output.\n- **AI Strategy Builder** (`/ai-builder`) — describe the idea in plain language; the assistant extracts requirements, configures real fields, validates and saves only after your approval.\n- **External Sources** (`/external-sources`) — connect a provider, map rule templates once, and reuse them for signals.\n- **Import Package** (`/import`) — load a ZIP package exported from another Strategy Factory workspace.",
      },
      {
        heading: "What the Strategy Bank keeps",
        body: "Saving a strategy to the API creates or updates its record in the Strategy Bank. Each change also records a version snapshot and can enqueue a canonical definition for Kuber Alpha sync. The bank holds drafts, ready candidates, tested strategies and imported definitions. Use `/compare` to check two saved strategies side by side and `/versions` to inspect or roll back history.",
      },
      {
        heading: "Safety boundary and offline behavior",
        body: "Every strategy stays in Strategy Factory until Kuber Alpha imports it. Import never activates a strategy: Kuber Alpha still requires validation, hash-bound four-eyes approval, deployment and account-locked activation. Live trading is not authorised until the management Gate 4 sign-off is completed. If the API is unreachable, read-only screens may show cached or empty states with an explicit message; mutations and sync actions require the API and fail closed.",
      },
    ],
  },
  {
    id: "navigation",
    title: "Navigation and Layout",
    category: "getting-started",
    order: 2,
    keywords: ["sidebar", "menu", "groups", "topbar", "help", "command palette", "filter", "role", "admin", "workspace"],
    relatedTopics: ["getting-started", "keyboard-shortcuts", "dashboard"],
    sections: [
      {
        heading: "Sidebar: role-aware workspace tabs",
        body: "- **Workspace** (always open) — Dashboard, Strategy Bank, Test & Validate, Kuber Alpha Readiness; Strategy Builder appears here for admin/trader only.\n- **Author** — AI Strategy Builder (admin/trader/analyst), External Sources and Risk Templates (admin/trader).\n- **Validate** — Strategy Compiler and Import Package (admin/trader), Backtesting (admin/trader/analyst).\n- **Reference** — Strategy Library, Knowledge Base, Documentation (all roles), Compare Strategies (review roles).\n- **Connectivity** — Engine Connectivity (admin only).\n- **Manage** — Version History and Adjustments (admin/trader).\n- **Administration** — Administration Overview, Users and Roles (admin only).\nSettings is available from the account menu only. Hidden legacy tools such as Templates remain reachable by URL/help. The sidebar shows your current workspace label (Admin workspace, Trader workspace, Analyst workspace, Risk approver workspace, Viewer read-only), so admin and normal user logins have clearly different tabs. Trading operations (positions, portfolio, orders, execution, live monitoring, trade journal, alerts, reports) are owned by Kuber Alpha and are not part of Strategy Factory navigation.",
      },
      {
        heading: "Collapsing, filtering and the sidebar footer",
        body: "Click a group heading to expand or collapse it; the choice is saved in this browser. Press `/` to focus the sidebar filter, type part of a destination name and press `Enter` to open the first match; `Escape` clears the filter. The footer shows your initials, the environment label (for example LOCAL) and live API status so you can see when the backend is down.",
      },
      {
        heading: "Topbar",
        body: "The topbar is a utility bar only: it shows the current role workspace label (not a duplicate breadcrumb/page title), a **Search or jump to** box that opens the command palette (`Ctrl+K`), the environment badge, focus mode, the theme toggle and the account menu. Admin/trader accounts also get the single primary **+ New Strategy** action; other roles do not see duplicate quick links. The account menu contains Platform overview, Settings, **Help for this page**, Keyboard shortcuts and Sign out. Market quotes and Engine Connectivity live on `/connectivity` (admin), not in the topbar.",
      },
      {
        heading: "Help on every page",
        body: "Every page title carries a small `?` trigger that opens the Help panel directly on that page's article. Pages with a custom header (Builder, Knowledge Base, strategy details, compiler session, documentation article) and public pages (Login, About, Guidelines) also have an inline `?` trigger. The floating `?` button opens the same route-aware article. Inside the panel you can search articles, browse by category, follow related topics and leave feedback; use `/docs` for long-form guides.",
      },
      {
        heading: "URLs and redirects",
        body: "The canonical URLs are listed in the sidebar. `/` opens the public overview, `/compiler` redirects to `/compiler/sessions`, `/journal-templates` redirects to `/settings`, and the legacy `/library/components`, `/library/rules` and `/library/strategies` URLs redirect to `/library`. Detail pages keep their own help: `/strategies/:id/docs`, `/testing/:id`, `/external-sources/:id`, `/compiler/sessions/:id` and `/docs/:slug`.",
      },
    ],
  },
  {
    id: "login",
    title: "Signing In",
    category: "getting-started",
    order: 3,
    keywords: ["login", "sign in", "auth", "password", "role", "session"],
    relatedTopics: ["getting-started", "user-management", "role-management"],
    sections: [
      {
        heading: "Signing in",
        body: "Open `/login` and enter your **Login ID** and **Password**, then submit the form. On success the app stores your session through the API's HttpOnly cookie and takes you to the page in the `redirect` query parameter when it is a safe internal path; otherwise it opens `/dashboard`. The login response includes your name, email, role and desk.",
      },
      {
        heading: "What your role controls",
        body: "Roles are hierarchical: **viewer** (read-only), **analyst** (read and analyze, including sync/test overview), **trader** (mutations such as saving, testing, queueing sync and emergency actions), **risk_approver** (independent maker-checker for Master Risk Governance approvals; does not get admin user/role management) and **admin** (all of the above plus user and role management). Administration is hidden from non-admin users and every protected API also enforces the role, so a missing button is not the only guard.",
      },
      {
        heading: "After you sign in",
        body: "You land on the Dashboard, which shows the four-step workflow and your Strategy Bank. Use the sidebar to open **Strategy Bank**, **Strategy Builder**, **Test & Validate** or **Kuber Alpha Readiness**. If your session expires while you are working, the API client emits an unauthorized event and you are returned to the login screen.",
      },
      {
        heading: "Troubleshooting",
        body: "If the form reports invalid credentials, check the Login ID and password with your administrator; there is no self-service password reset on this screen. If the API is unreachable, the form fails with a network or timeout message. Do not share accounts: every save, test, sync action and emergency stop is audited against the signed-in user. Ask an admin to create or activate your account on `/admin/users`.",
      },
    ],
  },
  {
    id: "settings-guide",
    title: "Settings and Preferences",
    category: "getting-started",
    order: 4,
    keywords: ["settings", "preferences", "theme", "validation", "llm", "admin"],
    relatedTopics: ["navigation", "admin-overview", "builder-overview"],
    sections: [
      {
        heading: "Appearance",
        body: "The **Appearance** card controls the dark/light theme with the Dark Mode switch. The same preference is available from the topbar theme toggle and persists across sessions in the browser. The default follows the system preference until you choose a theme.",
      },
      {
        heading: "Validation defaults",
        body: "The **Validation Defaults** card lets you keep validation enabled when saving a strategy and require exit rules before a strategy is accepted. These preferences shape what the Builder warns about; the server and the safety test suite still enforce their own validation, so turning a reminder off never bypasses a required rule.",
      },
      {
        heading: "Administration settings",
        body: "Administrators also see a **Global platform configuration** card with options such as allowing public templates and audit logging. Non-admin users do not see this card. Changes here affect the workspace, not your personal strategy definitions; treat them as operational controls and review them with your admin team.",
      },
      {
        heading: "Server status and secrets",
        body: "The page reports server-side LLM configuration status without exposing keys. API keys and provider credentials belong in server environment files, never in browser storage or strategy text. If a server capability reports unconfigured, the related feature shows an honest unavailable state instead of inventing results.",
      },
      {
        heading: "Kuber Alpha connection and two-way handshake",
        body: "Administrators also see **Kuber Alpha Connection & Two-Way Handshake**. It stores the Kuber Alpha base URL, username, password, service ID (default `strategy-factory`) and the shared API key / service HMAC secret used in both directions. Passwords and the API key are write-only in the browser: after saving they show as **Password saved** / **API key saved**, are sealed with AES-256-GCM in the backend credential vault, and are never returned by the API. Use **Test two-way handshake** after saving to verify three things: (1) the Kuber Alpha login accepts the username/password, (2) Strategy Factory → Kuber Alpha signed request is accepted by Kuber Alpha, and (3) Kuber Alpha → Strategy Factory signed callback is accepted by the `/api/execution/service/handshake` endpoint. The same shared API key must be saved in Kuber Alpha **Settings → Integration Wizard → Strategy Factory (Algo IQ)** (along with the Strategy Factory base URL, Login ID and password) before the callback can pass. Saving these settings updates the encrypted config used by strategy sync/execution paths and never activates a strategy or sends an order.",
      },
      {
        heading: "When settings do not match your expectation",
        body: "If theme or validation choices appear not to persist, check that browser storage is available and reload once. If an admin card is missing, confirm you are signed in with the admin role. Backend or preference failures are shown as errors or disabled controls rather than silently applying a different setting. If the handshake reports that the callback failed, confirm the API key on both sides is identical, that Kuber Alpha has saved its Strategy Factory provider Base URL pointing to the Strategy Factory `/api` endpoint, and that both services are reachable on the selected LAN URLs.",
      },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard — Strategy Factory Home",
    category: "getting-started",
    order: 5,
    keywords: ["dashboard", "home", "workflow", "strategy bank", "readiness", "overview"],
    relatedTopics: ["strategies", "builder-overview", "strategy-testing", "kuber-alpha-readiness"],
    sections: [
      {
        heading: "A focused command deck",
        body: "The Dashboard is deliberately focused on the strategy lifecycle: a six-tile KPI strip (Strategies in bank, Drafts, Ready, Tests approved, Synced to Kuber Alpha, Overall readiness), a full-height main deck with the Strategy Bank preview and a Kuber Alpha readiness panel side by side, and the four workflow cards (Build, Test & Validate, Send to Kuber Alpha, Strategy Bank) below. One **New Strategy** action is in the header. Market widgets, portfolio charts and recent-activity panels are not shown here; exports (CSV/PDF) live on Strategy Bank so the first screen stays focused and fast.",
      },
      {
        heading: "The four workflow cards",
        body: "1. **Build** — shows your draft count and links to the Strategy Builder, AI Builder, External Sources and Import Package.\n2. **Test & Validate** — shows how many strategies are paper/live test-approved, how many are not tested or failed, and the average health score; opens `/testing` (with a Backtest shortcut).\n3. **Send to Kuber Alpha** — shows how many strategies are imported, queued or need action and the bank-wide readiness score once test and sync data are available; opens `/readiness`. Queueing imports a definition and never activates it.\n4. **Strategy Bank** — shows the total saved count plus drafts and ready strategies; opens `/strategies` (with a Compare shortcut).",
      },
      {
        heading: "Strategy Bank preview",
        body: "The preview lists the twelve most recently updated strategies in aligned columns. Each row shows the strategy name (opens the read-only strategy details), family, version and market, its 0–100 readiness score, a readiness stage badge, the last update time and an **Edit** link to `/builder?id=...`. Stage badges are derived from real test and sync data: Draft, Ready to test, Testing, Blocked in testing, Ready for Kuber Alpha, Syncing to Kuber Alpha, Sync needs attention or In Kuber Alpha. The score and stage badge appear only when test and sync data are available. If you have more than twelve strategies, use **Open bank** or **View all strategies**. Overall readiness is shown in the top KPI tile and the readiness panel; it is advisory and never authorises activation.",
      },
      {
        heading: "Kuber Alpha readiness summary",
        body: "The right-hand card shows the **Overall readiness** score (the rounded average of every strategy's 0–100 score) with its band label, then counts strategies that are **Synced**, **Queued** and need **Action**, and lists up to four strategies not yet imported by Kuber Alpha. It reads test and sync data from the backend. If the API returns an error, your role cannot read sync status, or either status is still loading, the score shows an explicit loading/unavailable state instead of a number; the card never fabricates sync state.",
      },
      {
        heading: "Route A operational lifecycle dashboard",
        body: "The **Route A operational lifecycle** panel is read-only and reports total/draft/validated strategies, deployment pending, successfully deployed (requires Kuber Alpha ACK with a canonical STR- id; queue creation alone is not counted), rejected/blocked strategies, callback pending, reconciliation pending, failed/dead-letter items, source-wise signal status, Kuber connectivity, last successful synchronization and a reason for every rejected, blocked or pending-deployment strategy. When canonical push is enabled in PAPER it also checks signed S6 health; while flags are OFF it makes no remote connectivity claim. It never activates strategies, orders or executes trades.",
      },
      {
        heading: "Loading, empty and error states",
        body: "Strategies, test overview and sync status load independently, so one unavailable service does not hide the rest of the page. An empty bank explains how to build the first strategy. Each error panel has a Retry control. Counts are labelled when derived from loaded data, and an unavailable test or sync overview is shown as unavailable rather than zero.",
      },
    ],
  },
  {
    id: "docs-hub",
    title: "Documentation Hub",
    category: "getting-started",
    order: 6,
    keywords: ["docs", "documentation", "guides", "manual", "reference"],
    relatedTopics: ["docs-article", "navigation", "kuber-alpha-integration"],
    sections: [
      {
        heading: "Help versus Documentation",
        body: "The **Help panel** (inline `?` triggers and the floating `?` button) contains short, page-specific articles like this one. **Documentation** on `/docs` contains long-form guides covering architecture, integration, testing, risk and operations. Start with the page help when you need to complete a task; open Documentation when you need the deeper reference.",
      },
      {
        heading: "Browsing the Documentation hub",
        body: "`/docs` lists the documentation articles grouped by category. Selecting a topic opens `/docs/[slug]` with the article title, description, sections and code blocks. The content is bundled with the application, so reading it requires no external network call. Use the Back button on an article to return to the hub.",
      },
      {
        heading: "What the long-form guides cover",
        body: "The documentation set includes platform overview and workflow guides, strategy families, risk and execution concepts, the Strategy Compiler, synthetic backtesting, external sources and rule templates, **Kuber Alpha integration**, runtime operations and safety, security and service identity, and the UI screen/help map. The Integration & Operations category is the authoritative in-app summary of the Kuber Alpha boundary.",
      },
      {
        heading: "Finding the right guide",
        body: "Use the Help panel search for exact screen names or error terms. If you start from a page, open its inline `?` first and follow the **Related Topics** chips at the bottom of the article. From Documentation, use the category list to move between architecture, testing and operations material.",
      },
      {
        heading: "If an article is missing",
        body: "A missing slug shows an Article Not Found screen with a button back to `/docs`. If a page has no help mapping, the floating `?` opens the Help home instead; please report that gap so an article can be added. The help coverage test guards every application route and requires a detailed article for each one.",
      },
    ],
  },
  {
    id: "docs-article",
    title: "Reading a Documentation Article",
    category: "getting-started",
    order: 7,
    keywords: ["docs article", "guide", "slug", "reading", "reference"],
    relatedTopics: ["docs-hub", "navigation", "kuber-alpha-integration"],
    sections: [
      {
        heading: "Layout of an article",
        body: "`/docs/[slug]` opens a single long-form guide. At the top you see the category label, the article title with its page-help trigger, and a short description. Below that, each section has a heading, formatted paragraphs and optional code blocks. The Back button returns to the Documentation hub.",
      },
      {
        heading: "How to use a guide",
        body: "Read the overview first, then work through the sections in order. Guides often describe both the UI and the API contract, so they are useful when you need to understand why a control is disabled or what happens after a save, test run or sync action. Cross-check the page-specific `?` article for exact on-screen labels.",
      },
      {
        heading: "Topics available",
        body: "The hub includes guides on strategy building, families, risk and Greeks, the compiler and execution objects, backtesting, external sources, AI-assisted authoring, Kuber Alpha integration and sync, runtime operations, security and service identity, and this UI/help map. Categories are displayed on `/docs` so you can jump directly to the relevant area.",
      },
      {
        heading: "Missing or outdated content",
        body: "If the slug does not exist, the page shows Article Not Found and lets you return to `/docs`. Documentation is shipped with the app and may lag behind a newly added screen; the per-page help article and the screen itself take precedence for current labels. Report missing or stale content so the guide and coverage test can be updated together.",
      },
    ],
  },
  {
    id: "about",
    title: "About Strategy Factory",
    category: "getting-started",
    order: 8,
    keywords: ["about", "product", "overview", "features", "architecture"],
    relatedTopics: ["getting-started", "guidelines", "builder-overview"],
    sections: [
      {
        heading: "What this page covers",
        body: "The About page is a public product overview of Strategy Factory. It walks through the lifecycle from choosing a strategy family and configuring legs, through entry, strike, hedge, risk and exit design, to validation, backtesting and handoff. It also summarises the platform's modules and design goals.",
      },
      {
        heading: "How to use it",
        body: "Read this page when you are new to the platform or explaining it to a colleague. Use the top navigation to jump to the Dashboard, Guidelines or Sign In. The inline `?` beside the title and the floating help button open this article without leaving the page.",
      },
      {
        heading: "Who it is for",
        body: "Strategy Factory is aimed at strategy authors, analysts and traders who design and prepare options strategies. It assumes no live trading authority: authoring, testing and preparation happen here, while capital allocation, lifecycle approval, runtime controls and order execution belong to **Kuber Alpha** and its Vega order boundary.",
      },
      {
        heading: "Product boundary",
        body: "The About page describes capabilities, not a promise that every deployment has every optional provider or live credential configured. Features that depend on external services show honest unavailable states in the app. In particular, live trading remains unauthorised until the management Gate 4 sign-off is completed; do not treat product descriptions as approval to trade.",
      },
    ],
  },
  {
    id: "guidelines",
    title: "Strategy Builder Guidelines",
    category: "getting-started",
    order: 9,
    keywords: ["guidelines", "best practices", "strategy design", "risk", "exits"],
    relatedTopics: ["builder-overview", "risk-management", "templates"],
    sections: [
      {
        heading: "What this page is",
        body: "The Guidelines page is a public reference of practical rules for designing options strategies in Strategy Factory. It covers choosing a strategy family, matching it to a market view, sizing legs and hedges, defining entry rules, setting stop loss and targets, and combining exit types instead of relying on a single trigger.",
      },
      {
        heading: "How to apply the guidance",
        body: "Treat the guidelines as design advice while you build in the Strategy Builder. They help you avoid common mistakes such as undefined risk without a hedge, rules that conflict, or exits that only fire on one condition. They do not replace the built-in validation, the synthetic backtest or the safety test suite.",
      },
      {
        heading: "What it does not replace",
        body: "Guidelines are not enforced defaults and they do not approve a strategy. A strategy still has to pass validation, be reviewed in Test & Validate, be approved for the intended release status, and be synced to Kuber Alpha. Kuber Alpha's lifecycle and Gate 4 requirements remain mandatory regardless of how closely a design follows this page.",
      },
      {
        heading: "Related learning material",
        body: "Pair the guidelines with the Builder step articles (family, legs, entry, strike, hedge, adjustments, risk, exit, journal and outputs), the Strategy Families and Risk Management concept articles, and the Templates page for starting points. Use the inline `?` or floating help button to reopen this article at any time.",
      },
    ],
  },

  // ===== BUILD =====
  {
    id: "builder-overview",
    title: "Strategy Builder Overview",
    category: "builder",
    order: 1,
    keywords: ["wizard", "steps", "builder", "save", "package", "compile", "10 steps"],
    relatedTopics: ["family-selection", "leg-builder", "outputs", "strategy-testing"],
    sections: [
      {
        heading: "The 10-step Builder",
        body: "The Strategy Builder is a guided wizard with ten steps: 1) Strategy Family, 2) Leg Builder, 3) Entry Rules, 4) Strike, 5) Hedge, 6) Adjustments, 7) Risk Rules, 8) Exit, 9) Trade Journal and 10) Strategy Generator (Outputs). Each step has its own inline help trigger where available and its own article in the help panel.",
      },
      {
        heading: "Starting and navigating",
        body: "Use `/builder?new=1` from the Dashboard, Strategy Bank or empty states to start a new strategy. Existing strategies open with `/builder?id=<strategyId>` and load their saved legs, rules and settings. On wide screens the wizard sidebar lists every step; on narrower screens a step selector appears above the form. You can move between steps with Previous/Next, click a step in the sidebar, or use the Left/Right arrow keys when focus is not inside a field, button or link. Next validates the current step before advancing; jumping with the sidebar does not block editing, but **Finish & Save** validates all 10 steps before saving. **Save draft** is always allowed for incomplete work and stores the strategy as DRAFT with an explicit incomplete label.",
      },
      {
        heading: "What each step configures",
        body: "- **Strategy Family** — family, name, market, risk profile, objective, tags and description.\n- **Leg Builder** — add, remove and reorder option legs with action, CE/PE side, strike method, expiry, quantity/lot settings and per-leg features.\n- **Entry Rules** — visual nested rule groups and conditions for when the strategy may enter.\n- **Strike** — strike-selection logic and per-leg targeting.\n- **Hedge** — hedge legs, ratios and targeting to define or reduce risk.\n- **Adjustments** — per-strategy adjustment plan plus reusable adjustment templates; Kavach adjustment rules can be validated against the risk policy.\n- **Risk Rules** — stop loss, targets, position sizing and risk policy thresholds.\n- **Exit** — time, premium, Greek, stop-loss, target and other exit conditions.\n- **Trade Journal** — journal fields and metadata to capture with trades.\n- **Strategy Generator (Outputs)** — validate, compile, download JSON/DNA and export the strategy package.",
      },
      {
        heading: "Saving, importing and exporting",
        body: "**Save draft** creates a new server record the first time and updates the existing record afterwards; **Update** shows once an id is known. Save draft allows an incomplete configuration and always persists it as DRAFT; the toast says **Draft saved (incomplete)** with the number of remaining validation issues. **Finish & Save** runs full validation across all 10 steps: if any step fails it lists every error with its step name, does not call the API and does not redirect; when all 10 steps pass it saves and returns to Strategy Bank. The status line distinguishes a local draft from a server-confirmed save and reports save failures explicitly. The top toolbar can import a ZIP package, download a package ZIP, toggle the Knowledge Base panel, and save; `Ctrl+S` triggers Save draft. On step 10, compile and export controls generate the ExecutionObject and package files. Saving can enqueue a canonical definition in the sync outbox, but it never activates a strategy in Kuber Alpha.",
      },
      {
        heading: "Validation and resilience",
        body: "Next validates the current step; Save draft shows validation issues but still persists the incomplete draft as DRAFT; Finish & Save requires all 10 steps to pass and blocks completion otherwise. Errors appear in a red summary listing every problem. Each step renders inside an error boundary, so a rendering fault in one step does not blank the whole builder. A load error shows the server message with Retry, and save failures leave the wizard state intact so you can retry. Local drafts are auto-saved in the browser; server persistence still requires a successful save.",
      },
      {
        heading: "Builder readiness panel (score, Kavach and adjustment trades)",
        body: "The Builder context panel shows a live **Builder readiness** score (0–100) with breakdown: Core 20, Entry / exit / risk 20, Kavach parameters 25, Adjustment plan 20 and Adjustment trades 15. Blockers are actionable: step-related blockers are buttons that jump to the relevant wizard step, while runtime/evidence blockers are informational. Step 7 (Risk Rules / Kavach Adjustment Rules) also shows a compact inline readiness line. For an unsaved draft no Kuber Alpha request is made and runtime trade evidence is shown as unavailable/not checked; for a saved strategy the panel reads the existing read-only Kavach adjustment-status proxy and displays verified / no trades yet / attention / failed / unavailable honestly. It never fabricates adjustment trades, never activates a strategy and never sends orders; the score is advisory only.",
      },
      {
        heading: "After saving",
        body: "Open **Test & Validate** for the saved strategy (`/testing/<id>`) to run the health and safety checks, then open **Kuber Alpha Readiness** (`/readiness`) to review test approval, queue or retry sync, and confirm the import. The Strategy Bank lists every saved strategy with an Edit link back to this builder, and the strategy details page gives a read-only full summary.",
      },
    ],
  },
  {
    id: "builder-import",
    title: "Import Package",
    category: "builder",
    order: 12,
    keywords: ["import", "zip", "package", "upload", "validate", "export"],
    relatedTopics: ["builder-overview", "outputs", "import-export"],
    sections: [
      {
        heading: "What Import Package does",
        body: "The Import Package page (`/import`) loads a strategy from a Strategy Factory ZIP package file. It reads the package, validates the structure and leg data, and shows either the imported strategy summary or the exact validation errors. Importing never activates a strategy or sends orders.",
      },
      {
        heading: "Importing a package",
        body: "1. Open `/import` from the sidebar under Validate or from the Dashboard Build card.\n2. Click the upload area and choose a `.zip` package exported from Strategy Factory.\n3. Wait for validation; the page first shows **Importing package...**, then either **Import Successful** with a summary or **Import Failed** with the reason.\n4. Use the success actions to open the imported strategy in the Builder or import another package.",
      },
      {
        heading: "Using the Builder import button",
        body: "You can also import from the top toolbar of `/builder` using the **Import** button. The package is loaded into the wizard with a success toast, or rejected with a toast containing the errors. Loading a package replaces the wizard's current contents, so save or export unsaved work first.",
      },
      {
        heading: "Supported format and validation",
        body: "The package is a ZIP archive containing the generated strategy definition (JSON and Markdown documents). The importer checks the archive, strategy DNA and leg count; malformed archives, missing files or incompatible data are rejected with an error message. If an import fails, check that the ZIP is a Strategy Factory package (not a renamed file or partial download) and try exporting it again from the source strategy's step 10 Outputs.",
      },
      {
        heading: "Import versus sync",
        body: "Import Package is for moving a strategy definition between Strategy Factory workspaces or from a backup; it creates a local builder state that still needs to be saved to the Strategy Bank. Kuber Alpha sync is separate: saving the imported strategy and opening Kuber Alpha Readiness queues its canonical definition for Kuber Alpha import. Neither operation approves or activates it.",
      },
    ],
  },
  {
    id: "templates",
    title: "Strategy Templates",
    category: "templates",
    order: 1,
    keywords: ["templates", "legacy", "adjustment templates", "read-only", "catalogue"],
    relatedTopics: ["library", "rule-templates", "adjustment-studio"],
    sections: [
      {
        heading: "What the Templates page is",
        body: "Templates (`/templates`) is a **read-only legacy catalogue** of AdjustmentTemplate rows returned as the `TemplateItem[]` array contract. It is not an editor or a starter-strategy picker. Active reusable rule configuration (risk controls, versions, execution policy, activation) lives in **Rule Templates** (`/rule-templates`); strategy definitions live in the **Strategy Bank** (`/strategies`) and **Builder**.",
      },
      {
        heading: "Browsing and searching",
        body: "The header shows how many legacy rows are loaded. Use the search box (name, description, action) and the type filter (Strategy/Adjustment) to narrow rows. Each card shows only real fields supplied by the API: name, normalized type, description, action, priority and enabled state. Usage count, rating, market and author are not invented when the backend has no such data (they are null/omitted).",
      },
      {
        heading: "No click affordance; where to manage configuration",
        body: "Cards are informational `<article>` blocks with no cursor/hover click affordance and no edit/delete controls. To create or edit a reusable **Rule Template** open `/rule-templates`; to manage legacy adjustment actions open `/adjustments` (Adjustment Studio). The page links directly to Rule Templates from the header and empty state.",
      },
      {
        heading: "Loading, empty and unavailable states",
        body: "While the catalogue loads, the page shows a skeleton. If there are no legacy rows, an empty state explains that this is the legacy catalogue and offers **Open Rule Templates**; if filters match nothing, it invites you to adjust the search. If the backend is unreachable the page shows a **Templates unavailable** state with Retry; it never invents template rows or fake ratings.",
      },
      {
        heading: "Templates versus Rule Templates, Library and Strategy Bank",
        body: "Templates (`/templates`) = legacy read-only adjustment-template catalogue; Rule Templates (`/rule-templates`) = active reusable configuration with versions, risk controls and execution policy; Strategy Library (`/library`) = read-only READY/ACTIVE saved strategies; Strategy Bank (`/strategies`) = your saved strategies with full actions. Use Rule Templates for reusable rules, Library to browse details read-only, and Strategy Bank/Builder for owned work prepared for Kuber Alpha.",
      },
    ],
  },
  {
    id: "library",
    title: "Strategy Library",
    category: "templates",
    order: 2,
    keywords: ["library", "read-only", "strategies", "components", "rules", "collection"],
    relatedTopics: ["templates", "strategies", "builder-overview"],
    sections: [
      {
        heading: "What the Strategy Library is",
        body: "The Strategy Library (`/library`) is a **read-only catalogue** backed by `GET /templates/library`, which now returns a `LibraryItem[]` array of READY or ACTIVE saved strategies (id, name, type `Strategy`, description, market, category, complexity/riskProfile when present, status, tags). It never returns a wrapped `{ strategies, templates }` object and never crashes on non-array payloads; Components and Rules tabs remain empty unless such items are supplied by the API.",
      },
      {
        heading: "Browsing the library",
        body: "Use the Strategies/Components/Rules tabs to switch views. Strategy cards show the real category, market (derived from the strategy's `marketSelection` indices/stocks), optional complexity (riskProfile) and description. Clicking a Strategy card opens its read-only dossier at `/strategies/<id>/docs`; there is no edit control here. Loading, error (with Retry) and empty states are explicit.",
      },
      {
        heading: "Legacy URLs",
        body: "Older links to `/library/strategies`, `/library/components` and `/library/rules` now redirect to `/library`. The same tabs are available there, so bookmarks continue to work. This keeps one canonical library screen and one help article instead of three overlapping pages.",
      },
      {
        heading: "Using library entries",
        body: "Strategy Library entries are read-only snapshots of saved strategies that are READY or ACTIVE. Open the dossier link to inspect legs, rules and risk; use the Builder (`/builder?id=...`) or Strategy Bank (`/strategies`) when you need to edit, test, queue or retry sync. Library entries never execute trades, carry approval, or activate a strategy.",
      },
      {
        heading: "When the library is unavailable",
        body: "If the backend cannot be reached, the page shows a **Library unavailable** state with a Retry button instead of mock entries. Check API health in the sidebar footer or `/connectivity`, then retry. If there are no READY/ACTIVE strategies, the empty state points you to Strategy Bank; Components/Rules tabs explain that reusable rule configuration lives in Rule Templates (`/rule-templates`).",
      },
    ],
  },
  {
    id: "knowledge-base",
    title: "Knowledge Base",
    category: "concepts",
    order: 5,
    keywords: ["knowledge", "KB", "articles", "search", "reference", "seed"],
    relatedTopics: ["knowledge-usage", "builder-overview", "getting-started"],
    sections: [
      {
        heading: "What the Knowledge Base contains",
        body: "The Knowledge Base (`/knowledge`) is an in-app reference of options strategy guidance, architecture notes, patterns, rule examples, lessons, templates and common mistakes. It ships with a bundled seed set (58+ articles across 7 categories) and can also load and save entries through the knowledge API.",
      },
      {
        heading: "Layout and navigation",
        body: "The page has a collapsible sidebar with categories and document entries, and a main area that switches between a dashboard view and a single document view. The breadcrumb shows **Knowledge Base** with the current document title; the inline `?` beside it opens this article. Use the sidebar toggle to give the document more room on smaller screens.",
      },
      {
        heading: "Searching and reading",
        body: "Switch to the dashboard and use search to filter entries by title, content or tags. Select an entry to read it in the document view, then return to the dashboard or pick another entry from the sidebar. Articles are reference material only and do not change strategy settings unless you deliberately copy a pattern into the Builder.",
      },
      {
        heading: "Adding, seeding and deleting entries",
        body: "Use **New Entry** to open the entry form and save a new knowledge document with a title, category, content and tags; Markdown formatting is supported. **Seed** adds the bundled starter articles that are not already present. Deleting an entry removes it from the list; use this only for entries you created by mistake or no longer need, because the Knowledge Base has no approval workflow.",
      },
      {
        heading: "Offline behavior and limits",
        body: "If the backend is temporarily unavailable, locally cached or bundled entries may still be readable and the page indicates that server data is unavailable. Creating or deleting entries requires the API and reports a toast if it fails. The Knowledge Base is not a runtime or approval system; use Test & Validate and Kuber Alpha Readiness for readiness decisions.",
      },
    ],
  },

  // ===== STRATEGIES & COMPARE =====
  {
    id: "strategies",
    title: "Strategy Bank",
    category: "strategies",
    order: 1,
    keywords: ["strategy bank", "my strategies", "saved", "filter", "delete", "export", "reorder"],
    relatedTopics: ["strategy-details", "builder-overview", "kuber-alpha-readiness", "compare"],
    sections: [
      {
        heading: "Every strategy stays here",
        body: "The Strategy Bank (`/strategies`, formerly My Strategies) is the single home for every strategy saved to your workspace: drafts, ready candidates, validated definitions and strategies already imported into Kuber Alpha. Nothing leaves the bank when you send it to Kuber Alpha; the record stays available for editing, testing, comparing and reuse.",
      },
      {
        heading: "Reading a strategy row",
        body: "Each row shows the strategy name (opens the read-only details page), market and family badges, creation mode (AI or External when not manual), version, owner, leg/rule/adjustment counts, lifecycle status, risk level and last update time. Statuses include DRAFT, READY, ACTIVE, VALIDATING and DISABLED. Clicking the row opens the web Builder for that strategy.",
      },
      {
        heading: "Finding and ordering strategies",
        body: "Use the status filter to show all, active, draft or ready strategies. Drag rows by the grip handle to set your preferred order; the order is saved in this browser using `osf-strategy-order`. The order applies to the list view you see after reload. Use the sidebar filter or the topbar command palette when the bank grows large.",
      },
      {
        heading: "Row actions",
        body: "- **Edit** opens `/builder?id=<id>` to change the full strategy.\n- **Quick edit** (sliders icon) changes name, status and risk profile metadata.\n- **Activity** opens the audit drawer for the strategy.\n- **Test & Validate** (shield icon) opens `/testing/<id>`.\n- **Details** (document icon) opens the read-only strategy summary.\n- **Delete** asks for confirmation and permanently removes the strategy; this cannot be undone.",
      },
      {
        heading: "Header actions and exports",
        body: "The header links to **Kuber Alpha Readiness** and **New Strategy**, and can export the currently filtered list to CSV or PDF. CSV includes the row metadata; PDF renders a formatted report. Exports are snapshots of the list on screen and do not change server data.",
      },
      {
        heading: "What to do after saving",
        body: "Open the strategy in Test & Validate to run the safety suite, then check Kuber Alpha Readiness to see whether its definition is queued or synced. If the API is unavailable, the bank shows an error with Retry instead of cached fake rows. Deleting a strategy removes it from the bank; queue and import state for that strategy is no longer shown there, so confirm before deleting.",
      },
    ],
  },
  {
    id: "strategy-details",
    title: "Strategy Details (Read-Only View)",
    category: "strategies",
    order: 4,
    keywords: ["strategy details", "docs", "read only", "kavach", "adjustments", "audit"],
    relatedTopics: ["strategies", "builder-overview", "strategy-testing", "kuber-alpha-readiness"],
    sections: [
      {
        heading: "What this page shows",
        body: "`/strategies/[id]/docs` is the read-only dossier for one saved strategy. It loads the full strategy record through the API and displays its description, metadata, legs, entry rules, strike and hedge configuration, adjustment plan, risk and exit settings, and journal options in one scrollable document.",
      },
      {
        heading: "Header and actions",
        body: "The top bar returns to the Strategy Bank. Action links open **Test & Validate** for this strategy (`/testing/<id>`), **Kuber Alpha Readiness** (`/readiness`), **Edit in Builder** (`/builder?id=<id>`) and Back to list. Beside the strategy title, badges show lifecycle status, risk profile and family; the inline `?` opens this help article.",
      },
      {
        heading: "Sections in the dossier",
        body: "The page starts with description and notes, IDs, creation/update timestamps, expiry, trading hours and custom sessions. Later cards render enabled legs, entry rule groups with their operators and conditions, strike and hedge settings, the adjustment plan and parameters, risk/exit controls and boolean journal flags. Use this view to verify exactly what is saved before testing or handing off.",
      },
      {
        heading: "Kavach adjustment and Kuber Alpha status",
        body: "A dedicated section reports the Kavach adjustment status for the strategy version: monitoring binding, sync/effective status, config versions and hashes, alerts and adjustment execution history, loaded read-only from Kuber Alpha through the API. If Kuber Alpha is unavailable or no binding exists, the page says so explicitly; it never shows fake status, fake configs or fake executions. Refresh reloads the read-only data.",
      },
      {
        heading: "Builder readiness card",
        body: "A **Builder readiness** card near the top shows the advisory 0–100 configuration score (Core 20, Entry / exit / risk 20, Kavach parameters 25, Adjustment plan 20, Adjustment trades 15) with cap reason, blockers and runtime evidence status/detail. It reuses the same read-only Kavach adjustment-status query as the status/audit card below; when Kuber Alpha is loading or unavailable, trade evidence is shown as pending/unavailable (never fabricated), and the server-side configuration score remains capped below ready until read-only trade evidence is verified.",
      },
      {
        heading: "When to use it",
        body: "Use the dossier for review, documentation and debugging: confirm leg counts and rule logic, inspect the adjustment config hash, or share the exact saved definition with a reviewer. To change anything, move to the Builder; saving creates a new version and may enqueue a new canonical sync. Editing here is intentionally not possible.",
      },
    ],
  },
  {
    id: "compare",
    title: "Comparing Strategies",
    category: "strategies",
    order: 3,
    keywords: ["compare", "side by side", "comparison", "versus", "candidates"],
    relatedTopics: ["strategies", "versions", "strategy-details"],
    sections: [
      {
        heading: "Side-by-side comparison",
        body: "`/compare` places saved strategies next to each other so you can inspect differences before testing or handing a candidate to Kuber Alpha. Pick a strategy in each slot selector and use the add/remove controls to change how many columns are shown. At least two saved strategies are required; if you have fewer, the page shows an empty state linking to the Strategy Bank.",
      },
      {
        heading: "What is compared",
        body: "For each selected strategy the page aligns five groups: **Identity & Metadata**, **Leg Configuration**, **Risk Parameters**, **Entry & Exit Rules**, and **Hedging & Adjustments**. Rows use the saved strategy records, so what you see matches the current saved definitions rather than unsaved Builder changes.",
      },
      {
        heading: "How to use it",
        body: "1. Open `/compare` from the Operations group in the sidebar or the Dashboard Strategy Bank card.\n2. Select a saved strategy in each slot; add another slot if you need a third candidate.\n3. Review the aligned rows to spot different families, leg counts, strikes, risk limits, rule logic or adjustment plans.\n4. Note the changes you want, then open the relevant strategy in the Builder and make them there.",
      },
      {
        heading: "Good times to compare",
        body: "Compare a manual design with an AI-assisted or external-source candidate before choosing what to test. Compare two versions of an idea (aggressive vs hedged) before committing a test run. Compare a candidate against the strategy already imported into Kuber Alpha to confirm the new definition will differ only where intended.",
      },
      {
        heading: "Limits",
        body: "Compare is read-only. It does not edit strategies, run tests, approve releases or queue sync. If the strategy API is unavailable, the page shows an error/empty state rather than partial fake rows. After choosing a candidate, run Test & Validate and then check Kuber Alpha Readiness.",
      },
    ],
  },

  // ===== VALIDATE: COMPILER / BACKTEST / OUTPUTS =====
  {
    id: "compiler",
    title: "Strategy Compiler Sessions",
    category: "compiler",
    order: 1,
    keywords: ["compiler", "sessions", "compile", "execution object", "requirements"],
    relatedTopics: ["compiler-session", "builder-overview", "outputs"],
    sections: [
      {
        heading: "What Compiler Sessions are",
        body: "The Strategy Compiler turns a strategy concept or saved definition into a structured, validated execution model. `/compiler/sessions` is the list of compiler conversations: each session captures requirements, design decisions and a generated architecture for one strategy idea. `/compiler` redirects here.",
      },
      {
        heading: "Creating and opening a session",
        body: "Enter a **Session Title** (for example Weekly Nifty Iron Condor) and create the session. It opens `/compiler/sessions/[id]`, where the conversation workspace lets you describe the idea, clarify requirements and generate/refine the architecture. Existing sessions appear in the list; select one to continue or delete it with confirmation when it is no longer needed.",
      },
      {
        heading: "What compilation produces",
        body: "Compilation validates completeness and consistency, then produces an ExecutionObject-style model with strategy identity, family, version, market, risk profile, legs, state-machine/decision logic and a content hash. You can also compile from the Builder's step 10 (Strategy Generator / Outputs), which shows errors, warnings and a summary including name, family, leg count, hash and compilation time.",
      },
      {
        heading: "Where compiled objects go",
        body: "Objects compiled from the Builder Outputs step are saved as compiled package artifacts from Step 10 (`saveCompiledExecution` → `/compiler/executions`). The separate Execution Portal route was retired in Stage 2; compiled models are authoring artifacts, not orders or activation. Compiler sessions live server-side.",
      },
      {
        heading: "Errors, limits and next steps",
        body: "If required fields, legs, rules or risk settings are missing or contradictory, compilation reports errors and warnings instead of producing a misleading object. Treat compiler output as the bridge from design to review: save the strategy in the Strategy Bank, run Test & Validate for executable safety checks, and only then prepare it for Kuber Alpha on the Readiness page.",
      },
    ],
  },
  {
    id: "compiler-session",
    title: "Compiler Session Workspace",
    category: "compiler",
    order: 6,
    keywords: ["compiler session", "conversation", "workspace", "requirements", "architecture"],
    relatedTopics: ["compiler", "builder-overview", "outputs"],
    sections: [
      {
        heading: "The conversation workspace",
        body: "`/compiler/sessions/[id]` is the working view for one compiler session. It shows a guide line with an inline `?` help trigger and the conversation workspace below. The workspace is designed for iterative requirement gathering: you describe the trading idea, answer clarification questions, attach supporting documents if needed, and review the structured interpretation.",
      },
      {
        heading: "Working through a session",
        body: "State the instrument, view, strategy family or structure, risk tolerance, entry and exit intent, and any adjustment rules. The session extracts requirements and identifies gaps; fill those gaps in follow-up messages. As requirements become complete, generate or refine the proposed architecture and inspect legs, risk settings and decision logic before using it.",
      },
      {
        heading: "From session to builder",
        body: "A compiler session is a design aid, not the final saved strategy. Use its output to configure the real fields in the Strategy Builder, then save the strategy to the Strategy Bank. If you prefer a visual start, use the Builder or AI Builder directly; all paths converge on the same canonical strategy schema.",
      },
      {
        heading: "Limits and verification",
        body: "AI-assisted interpretation and generated architectures must be reviewed by a person. The compiler validates structure, not market profitability. Saving and compiling a strategy does not approve it for Kuber Alpha: run Test & Validate, confirm the test release and open Kuber Alpha Readiness. Session content is not an execution instruction and cannot place orders.",
      },
    ],
  },
  {
    id: "backtesting",
    title: "Backtesting (Synthetic Paths)",
    category: "compiler",
    order: 4,
    keywords: ["backtest", "synthetic", "simulation", "equity curve", "trades", "unsupported rules"],
    relatedTopics: ["compiler", "strategy-testing", "risk-management"],
    sections: [
      {
        heading: "What backtesting does here",
        body: "`/backtest` runs your saved strategy through the backend's deterministic **synthetic option-path** engine. It is explicitly labelled **SYNTHETIC PATHS**: the results are generated from configured assumptions and are not historical market data or evidence of future performance. The page uses real saved strategies and configured thresholds, not mock rows.",
      },
      {
        heading: "Running a backtest",
        body: "Choose a saved strategy from the dropdown, pick a start date and an end date, and run the simulation. Configure commission (FLAT ₹ per lot per side or PERCENT of premium per side) and slippage (POINTS per unit or PERCENT of leg price); both are applied per leg on entry and exit and are always adverse to the leg's BUY/SELL direction. Stop-loss/target levels are evaluated on net PnL after costs. The synthetic engine assumes a 50-unit lot per contract lot. If the request fails, the page shows a **Backtest Failed** panel with the server error instead of a partial chart.",
      },
      {
        heading: "Reading the results",
        body: "Results include an equity curve, summary performance metrics and a trade table with entry, exit, exit reason, PnL and return per trade. Review both the headline metrics and the trade sequence, including the exit reasons. Unsupported rules are reported explicitly rather than being silently ignored, so a result can reveal that part of your logic was outside the simulator.",
      },
      {
        heading: "Limitations to keep in mind",
        body: "Synthetic results depend on the engine's assumptions and should not be presented as historical performance. They can help sanity-check rule behaviour, but they do not prove execution safety, data connectivity, loop prevention or broker reconciliation. Use the Test & Validate suite for those checks and read the Kuber Alpha integration guide for the approval boundary.",
      },
      {
        heading: "Troubleshooting",
        body: "If the page reports no strategies, save one in the Builder first. If a run fails, check that dates are valid and that the API/backend is reachable, then retry. A strategy with unusual or unsupported rules may return warnings or fewer trades; adjust the configuration or rely on the test suite's explicit scenario checks rather than treating the backtest as approval.",
      },
    ],
  },

  // ===== MANAGE =====
  {
    id: "versions",
    title: "Version History and Audit Log",
    category: "versions",
    order: 1,
    keywords: ["version", "history", "rollback", "compare", "audit", "snapshot"],
    relatedTopics: ["audit-log", "strategies", "strategy-details"],
    sections: [
      {
        heading: "Version History page",
        body: "`/versions` tracks saved strategy changes, rollback and audit history. It has three tabs: **Versions** (snapshots recorded when a strategy is saved and changed), **Compare** (inspect differences between versions) and **Audit Log** (server-recorded mutation events). Strategy versions are created inside the same transaction as definition mutations so a rollback/export can reproduce what was saved.",
      },
      {
        heading: "Inspecting versions",
        body: "The Versions tab lists version number, change summary, author and date. Select a version to inspect its snapshot metadata and changes. The Compare tab lets you review differences between revisions; use it before rolling back so you know exactly what will be restored. The snapshot includes the strategy's legs and settings at that point in time.",
      },
      {
        heading: "Rolling back",
        body: "Rollback restores the chosen version as the current saved strategy after a confirmation dialog. Rollback is a server-side mutation: it requires an allowed role and is recorded in the audit trail. Because the restored content is a definition change, check the Strategy Bank and Kuber Alpha Readiness afterwards to see whether a new canonical sync is queued; rollback does not activate or deploy anything in Kuber Alpha.",
      },
      {
        heading: "Audit Log",
        body: "The Audit Log tab lists append-only mutation entries with action, strategy name, actor and timestamp. Strategy-specific activity is also available from the Strategy Bank row's **Activity** action. The audit trail records who changed what; it does not by itself mean a strategy passed tests or was approved for live use.",
      },
      {
        heading: "Unavailable and empty states",
        body: "If the version or audit API is unreachable, the page shows an error state with Retry instead of inventing history. An empty list means no versions or audit entries exist yet for the selected scope. Use the Strategy Bank to pick a saved strategy, save a change in the Builder to create a new version, and recheck the tab.",
      },
    ],
  },
  {
    id: "adjustment-studio",
    title: "Adjustment Studio",
    category: "builder",
    order: 16,
    keywords: ["adjustments", "templates", "studio", "trigger", "priority", "max executions", "conditions"],
    relatedTopics: ["adjustments-concept", "builder-overview", "risk-rules", "kuber-alpha-integration"],
    sections: [
      {
        heading: "What Adjustment Studio is",
        body: "`/adjustments` manages reusable adjustment templates persisted by the backend. Templates describe repeatable adjustment actions such as shifting strikes, rolling legs or changing quantity, with trigger conditions and parameters. They are reusable building blocks; each strategy's actual adjustment plan is configured in the Builder's Adjustments step (step 6).",
      },
      {
        heading: "Creating or editing a template",
        body: "Open the create form and set **Name**, **Type**, **Action** (for example SHIFT_ATM), a description, **Priority**, **Max executions** and any cooling period/execution order. Enter the trigger and parameters as JSON objects, for example a rule group with an operator and rules for the trigger and an object such as rollSteps for parameters. The form validates JSON before saving and reports errors instead of storing malformed rules.",
      },
      {
        heading: "Managing templates",
        body: "The list shows each template's name, type, action, enabled state, priority, limits and JSON summary. Enable or disable templates, edit them inline, and delete with a confirmation dialog when a template is no longer needed. All mutations go through the adjustments API and require an appropriate role; success and failure are reported with toasts.",
      },
      {
        heading: "How templates connect to strategies",
        body: "In the Builder's Adjustments step you can select and configure reusable adjustments and edit the per-strategy adjustment plan. The plan is validated against the risk policy (including D-U11 consistency rules), and a content change increments the plan's config version. Kuber Alpha and Kavach validate the same canonical adjustment structure; Kavach monitors and raises alerts while Kuber Alpha validates and executes through its RMS/Vega boundary.",
      },
      {
        heading: "Safety and best practices",
        body: "A template by itself never executes an adjustment or places an order. Keep templates small and test their effect through the strategy's test suite and paper validation. Use priority and max-execution limits to prevent loops, document the trigger and parameters clearly, and avoid editing a template used by active strategies without reviewing their adjustment plan and config version afterwards.",
      },
    ],
  },
  {
    id: "strategy-testing-detail",
    title: "Per-Strategy Testing Dashboard",
    category: "platform",
    order: 22,
    keywords: ["testing detail", "health score", "release status", "morning check", "bugs", "approval", "emergency stop"],
    relatedTopics: ["strategy-testing", "kuber-alpha-readiness", "strategies"],
    sections: [
      {
        heading: "What this page shows",
        body: "`/testing/[id]` is the individual quality and safety dashboard for one saved strategy. Its header identifies the strategy, family, ID, version, enabled/total legs and folder. It shows current release status and eligibility blockers, health score, the latest run with module summary and test cases, previous runs, the daily check, safety configuration, bug register, approval history and immutable test reports.",
      },
      {
        heading: "Running tests and regressions",
        body: "Use the test actions on this page to run the strategy's full suite or regression. Tests execute in the backend against the strategy's real configuration; results update the health score and release status and write versioned reports (PDF/Markdown/Test_Cases.json) to the report repository. Mutation actions require trader or admin; reviewers with analyst access can inspect results but not trigger writes.",
      },
      {
        heading: "Health score and release status",
        body: "The health score is a weighted 0–100 score across functional correctness, execution safety, scenario coverage, broker/data connectivity, regression stability, latency and documentation. A critical safety failure overrides the score and blocks approval. Release statuses are **BLOCKED**, **TESTING**, **PAPER APPROVED** and **LIVE APPROVED**. Failed critical/high cases create bug records that must be resolved and re-verified by regression before approval can advance.",
      },
      {
        heading: "Daily morning check and emergency stop",
        body: "The daily morning health check runs the pre-market checks (configuration, connectivity, reconciliation, limits, loop protection, emergency stop self-test and more). A critical failure keeps the strategy blocked and records the reason, log, corrective action and responsible role. Emergency stop freezes the strategy and sets its status to BLOCKED; it can only be cleared through the controlled reset action and does not override Kuber Alpha's runtime kill switches.",
      },
      {
        heading: "Approvals and the live boundary",
        body: "The Approval Centre (`/testing#approval-centre`, and the individual strategy `/testing/[id]` approval section) records developer sign-off, independent QA approval, PAPER approval and manual admin LIVE approval, hash-bound to the tested version. On `/testing` use the **Pending** and **Approval given** tabs to check what is pending versus recorded, see each stage as Pending/Given with approver and time, and click a row action (or a **Bulk give approval** button) to record approval; success shows **Approval given ✓** and refreshes the row. Server rules remain authoritative: developer sign-off and PAPER need admin/trader, QA needs a different admin/analyst account, PAPER/LIVE need a fresh passing daily check (live tick ≤5s), and LIVE is admin-only manual. A new version or config change never inherits prior approval; saving logic/risk changes can automatically schedule an affected regression. Passing every test and approval gate does not authorise live trading by itself: Kuber Alpha still requires its lifecycle and Gate 4 remains separate and unsigned until management sign-off.",
      },
      {
        heading: "Next steps after approval",
        body: "Once the strategy has the release status you need, open **Kuber Alpha Readiness** (`/readiness`) to queue or confirm its canonical sync and inspect import link status. Use the Master Control page (`/testing`) to compare strategies or run checks across the bank. If testing data fails to load, the page shows an error and retry action rather than inventing a score.",
      },
    ],
  },

  // ===== OPERATIONS =====
  {
    id: "kuber-alpha-readiness",
    title: "Kuber Alpha Readiness",
    category: "platform",
    order: 23,
    keywords: ["readiness", "readiness score", "score", "0-100", "kuber alpha", "send", "queue", "sync", "outbox", "import", "retry", "handoff", "route a", "canonical push", "return events", "reconciliation", "source intake", "builder readiness", "kavach parameters", "adjustment trades", "adjustment plan"],
    relatedTopics: ["kuber-alpha-integration", "strategy-testing", "strategies", "external-sources"],
    sections: [
      {
        heading: "Purpose of this page",
        body: "`/readiness` is the focused handoff screen between Strategy Factory and Kuber Alpha. It combines the saved strategies in your bank with their latest test release status, the canonical sync outbox and the Kuber Alpha import link so you can see what is ready, queued, imported or blocked. It is a preparation view: it never activates a strategy or sends orders.",
      },
      {
        heading: "Summary cards and filters",
        body: "The five summary cards show **Overall readiness** (rounded average of every strategy's 0–100 score with band label), **In Strategy Bank**, **Test approved** (paper- or live-approved; never tested counts separately), **Synced to Kuber Alpha** (with queued count) and **Needs action** (not queued or requiring review). Overall readiness shows `…` while data loads and `—` if test or sync status is unavailable. Use the search box to match name, family, version or ID, and the filter to show all strategies, needs sync or attention, test approved, or synced.",
      },
      {
        heading: "What the table columns mean",
        body: "- **Strategy** — name opens the read-only details; the subtitle shows family, version and lifecycle status; **Edit in Builder** opens the wizard.\n- **Readiness** — the per-strategy 0–100 score, its band label, a compact component breakdown (Tests, Health, Safety, Sync, Link) and a **Capped** reason when a hard cap applied.\n- **Tests** — Not tested, Blocked, Testing, Paper approved or Live approved, with health score, critical bug count and emergency-stop badge. Open the per-strategy testing dashboard from the link.\n- **Sync to Kuber Alpha** — Synced, Queued, Retrying, Rejected, Not queued, Checking or Unavailable, plus the latest definition version, attempts, Kuber Alpha strategy ID, import status/time and last sync error when present.\n- **Action** — **Queue sync** or **Retry sync** for trader/admin when action is possible.",
      },
      {
        heading: "Readiness score (0–100)",
        body: "Each strategy's score is calculated from observed data only:\n- **Tests 0–35** — 35 when release is PAPER_APPROVED or LIVE_APPROVED (and not emergency-stopped); 10 while TESTING; 0 otherwise.\n- **Health 0–20** — `round(healthScore / 100 × 20)` from the latest test overview, or 0 when no test result exists.\n- **Safety 0–15** — 15 when a test run exists, is not emergency-stopped, has no open critical bugs and passed loop prevention; otherwise 0.\n- **Sync 0–20** — 20 when synced to Kuber Alpha; 10 while queued; 0 otherwise.\n- **Import link 0–10** — 10 when a Kuber Alpha strategy id or IMPORTED/DUPLICATE import link exists; otherwise 0.\nHard caps prevent misleading totals: emergency stop caps at **20**; BLOCKED release or critical safety override at **40**; open critical bugs or rejected sync at **50**; retrying sync or unavailable sync/test visibility at **60**. Bands: **85–100 Ready for handoff**, **65–84 Almost ready**, **40–64 In progress**, **1–39 Needs work**, **0 Not started**. The overall score is the rounded average of all strategies in the bank. Scores are advisory only and never grant test approval, Kuber Alpha lifecycle approval or live-trading authorisation.",
      },
      {
        heading: "Strategy Builder readiness (Kavach parameters & adjustment trades)",
        body: "Alongside the handoff score, the page shows an advisory **Strategy Builder readiness** score (0–100) for core configuration, Kavach parameters, adjustment plan/actions and read-only adjustment-trade evidence. Components: **Core structure 20**, **Entry / exit / risk 20**, **Kavach parameters 25**, **Adjustment plan / actions 20**, **Adjustment-trade evidence 15**. The bank summary panel shows the average Builder score, average Kavach component (/25), average adjustment-plan component (/20) and how many strategies have unverified trade evidence. Each row shows the Builder score, component breakdown, cap reason and top blocker; **Check trades** loads that strategy's read-only Kuber Alpha Kavach adjustment-trade evidence on demand (no external call on page load for every row) with a Refresh action and honest loading/error states. Server-side Builder metrics are configuration-only (runtime evidence unavailable, capped at 80 and requiring read-only evidence for 'ready'); Builder caps include emergency stop 20, invalid Kavach plan 40, blocked tests 40, incomplete adjustment config or open critical bugs 50, failed trade evidence 60, missing Kavach plan or invalid binding 70, evidence needing attention 75 and unavailable/not-exercised evidence 80. **No trade evidence is fabricated**: unavailable or not-exercised states are labelled explicitly and never award runtime points. The Builder score is advisory only and never grants approval, activation or live-trading authorisation.",
      },
      {
        heading: "Queueing and retrying sync",
        body: "**Queue sync** calls the backend outbox enqueue endpoint for that strategy. The backend builds a canonical envelope, validates it (returning a 422 with details if the definition cannot be exported), and creates an idempotent outbox row keyed by strategy, snapshot hash and event type. **Retry sync** resets a FAILED or DEAD_LETTER outbox entry to PENDING. The sync worker signs requests with service HMAC and an idempotency key and retries transient errors with backoff; permanent rejections stay visible with their error. Queuing requires trader or admin; viewers/analysts see read-only or unavailable states.",
      },
      {
        heading: "What happens inside Kuber Alpha",
        body: "A successful sync means Kuber Alpha imported the canonical definition. It does **not** mean the strategy is active. Kuber Alpha owns validation, the approval-bound lifecycle (validate → four-eyes approve hash-bound → deploy/ready → activate with account lock), runtime controls, instances and all order execution via Vega. Strategy Factory only prepares and publishes the definition — there is no instance binding or execution relay in Strategy Factory after Stage 2.",
      },
      {
        heading: "Honest unavailable states and limits",
        body: "Strategies, test overview and sync status are fetched independently. If test status or sync status cannot be read (backend error or insufficient role), the page shows an explicit warning and Retry rather than a fabricated count. Live/paper instances, execution and relay operations are handled inside Kuber Alpha. Live trading remains unauthorised until the management Gate 4 sign-off is complete, even when a strategy is synced and approved for paper release.",
      },
      {
        heading: "Route A mapping/deployment operator panel and read-only status",
        body: "Below the readiness table, the **Route A mapping & canonical deployment** panel (admin/trader) configures the explicit ownerSubLogin/sourceId/externalStrategyId mapping and, when canonical push is enabled in PAPER, queues/processes/retries canonical S6 pushes and refreshes/reconciles remote status against Main Kuber Alpha. Actions fail closed while the flag is OFF; no activation, order, position or execution control exists and SF never activates a strategy (Kuber Alpha four-eyes lifecycle remains separate). The **Route A alignment (read-only)** status panel beside/below it shows feature flags (canonical push, signal feed, source intake, return callback, reconciliation), contract status, target URL/service and secret-configured indicators, configuration errors and gates/blockers, canonical mappings (`externalStrategyId` to `canonicalStrategyId`, config version, Kuber status), recent signal outbox rows with return feedback, signed return events (APPLIED/STALE/GAP/DEAD_LETTER) and source intake events. All Route A flags are OFF by default. External blockers (PAPER Route A deployment/base URL, PAPER S6/service principal, source owner contracts and formal RC1 sign-off) are listed for transparency.",
      },
    ],
  },

  // ===== ADMIN =====
  {
    id: "admin-overview",
    title: "Administration",
    category: "admin",
    order: 3,
    keywords: ["admin", "administration", "users", "roles", "monitoring", "rbac", "audit"],
    relatedTopics: ["user-management", "role-management", "audit-log"],
    sections: [
      {
        heading: "The admin hub",
        body: "`/admin` is the administration home for users, roles and system health. It is available only to users with the admin role; everyone else sees an **Access Denied** screen. The sidebar also hides Administration from non-admin users, but the route and server APIs enforce the restriction independently.",
      },
      {
        heading: "Cards and destinations",
        body: "- **Users** — opens `/admin/users` for creating, searching, activating, deactivating and deleting accounts.\n- **Roles** — opens `/admin/roles` for role definitions, levels and permission flags.\n- **Engine Connectivity & Health** — opens `/connectivity` for Lakshmi read-only status, DXCC engine live status, preserved Vega documentation and API/integration docs.\nThe lower cards show system metrics from the API; values are live or explicitly unavailable, never hardcoded.",
      },
      {
        heading: "Role-based access control",
        body: "Roles are hierarchical: viewer < analyst < trader < risk_approver < admin. risk_approver is the independent maker-checker role for Master Risk Governance approvals. Custom roles can add granular permission flags on top of the built-in hierarchy. Every mutation endpoint is guarded on the server; hiding a button only improves the UI. Administration actions should follow least privilege and be performed from named accounts so audit entries identify the real actor.",
      },
      {
        heading: "Audit trail",
        body: "Privileged mutations and strategy changes are recorded in the audit log with action, actor, timestamp and entity. Strategy-specific history is also available from the Activity drawer on the Strategy Bank and on `/versions`. Use these records when investigating who changed a strategy or account setting.",
      },
      {
        heading: "Admin checklist",
        body: "Review active users and role assignments regularly, deactivate leavers promptly, avoid sharing admin accounts, verify the admin count is intentional, and review system metrics here plus Engine Connectivity (`/connectivity`) and the audit log after operational changes. Operational alerting and live trading monitoring belong to Kuber Alpha. Admin access here does not grant authority to activate live trading in Kuber Alpha; that remains a separate Gate 4/lifecycle process.",
      },
    ],
  },
  {
    id: "user-management",
    title: "User Management",
    category: "admin",
    order: 1,
    keywords: ["users", "create user", "activate", "deactivate", "delete", "role", "desk"],
    relatedTopics: ["role-management", "admin-overview", "login"],
    sections: [
      {
        heading: "Managing users",
        body: "`/admin/users` lists workspace accounts with their name, email, role, desk, active status and actions. Admins can search users, create accounts, toggle active status and delete accounts. The page is admin-only and every mutation goes through the users API with role enforcement and audit logging.",
      },
      {
        heading: "Creating a user",
        body: "Click **New User** and complete the form: name, email, initial password, role (viewer, analyst, trader, risk_approver or admin) and desk. Create stays disabled until name, email and password are supplied. Choose the least role that lets the person do their job, share the initial password through a secure channel, and ask the user to sign in at `/login`.",
      },
      {
        heading: "Activating, deactivating and deleting",
        body: "Use the active switch to enable or disable an account without deleting its history; deactivating prevents sign-in. Use the delete button (with confirmation) to remove an account permanently. Delete is intentionally guarded because audit records and strategy ownership may reference the account. If a mutation fails, a toast reports the server error and the table remains unchanged.",
      },
      {
        heading: "Roles and desk assignment",
        body: "The five built-in roles are hierarchical: viewer (read-only), analyst (read/analyze and view test/sync overview), trader (author, test, queue sync and emergency actions), risk_approver (independent maker-checker for Master Risk Governance approvals) and admin (plus user/role administration). Assign a role based on duties, not seniority. Role permissions and custom roles are managed on `/admin/roles`.",
      },
      {
        heading: "Troubleshooting access",
        body: "If someone cannot sign in, check that the account is active and the password is correct. If the Access Denied screen appears on `/admin`, the user is not an admin. If a button is disabled on an operational page, their role is below trader or the API rejects the action; adjust their role only after confirming the need. Do not create shared accounts, because audit entries would no longer identify the person acting.",
      },
    ],
  },
  {
    id: "connectivity",
    title: "API & Connectivity",
    category: "platform",
    order: 9,
    keywords: ["api keys", "connectivity", "screener master key", "handshake", "heartbeat", "recovery", "dxcc", "kuber alpha", "provenance", "documentation"],
    relatedTopics: ["kuber-alpha-integration", "settings-guide"],
    sections: [
      {
        heading: "Universal connectivity framework and Strategy Factory boundary",
        body: "The Engine Connectivity page at `/connectivity` (and the API & Connectivity card in Settings) is the Strategy Factory side of the Algo IQ universal engine connectivity framework. Every participant — engines (Lakshmi, Ganesh, Surya, Kavach, Garuda, Vega, Chitragupta), applications (Kuber Alpha, DXCC, Strategy Factory), screeners, integrations and AI agents — has a registered identity and independent credentials. One universal shared key is never used. All mutations require admin (connection tests also allow trader); analysts can read overviews, logs, alerts and documentation. **Strategy Factory boundary:** no live trading, no positions, no trade imports; execution and order placement belong exclusively to Kuber Alpha. Vega is shared only for getting informed informational outputs (read-only). DXCC is the read-only source for engine information and all live status.",
      },
      {
        heading: "DXCC engine information and live status",
        body: "The **DXCC Engine Live Status** tab (also available under API & Connectivity → DXCC Engines and in Settings) displays the cached read-only DXCC snapshot fetched from `GET /api/v1/engines/connectivity` with the sealed DXCC read-only API key (`x-api-key`, scope `connectivity:read`). It lists every registered DXCC engine with category/layer/zone, Strategy Factory mapping, live status (LIVE, DEGRADED, STALE, DISCONNECTED, UNAVAILABLE, NOT_CONFIGURED — exactly the DXCC status, never fabricated), heartbeat timestamp/age, latency, API/WebSocket/Worker/health-probe status, DXCC connections, active alerts and a validated DXCC dashboard link. Summary cards show total/live/degraded/stale/disconnected/unavailable/not-configured engines, active alerts, average latency and connection counts. If DXCC is unreachable, the last successful snapshot is preserved and every row is marked STALE with the error, last successful sync time and consecutive failure count; if no read-only key is configured, the panel explains how to import it on `conn-strategy-factory-dxcc`. Refresh DXCC Engines (admin/trader) performs a read-only GET; Strategy Factory never probes engines, sends heartbeats to engines or changes DXCC.",
      },
      {
        heading: "API key management",
        body: "In API Keys choose an identity/engine, label and optional validity days and scopes, then Create API Key. The raw secret is shown once with Copy API Key and Copy Connection Configuration buttons; it is never returned again, never stored in plaintext (AES-256-GCM vault) and never written to logs or audit details. The table shows key ID, status (ACTIVE, GRACE, EXPIRED, DISABLED, REVOKED), expiry, last used, use count and scopes, with Test, Rotate (grace window), Deactivate/Activate and immediate Revoke actions. Rotation creates a new active key while the previous key remains usable only during the grace window. Revoking connectivity credentials never disables risk monitoring, stop-loss or kill-switch protection for running strategies.",
      },
      {
        heading: "Screener Master API keys and strategy provenance",
        body: "Core rule: one Screener = one Master API Key + N authorised strategies. Register a screener with owner user and client context; Strategy Factory creates the first Master API key (sk_…) and shows the secret once. Use New Master Key to add keys or rotate/revoke/test them. Register one or more strategies under the screener, either manually or in real time through the signed POST /api/connectivity/inbound/screener/strategy endpoint. Each strategy receives a unique Strategy ID, provenance hash and config hash, remains REGISTERED_INACTIVE/DRAFT, and carries Screener ID, parent key ID, owner user and client into the canonical definition source.provenance sent to Kuber Alpha. Signed alerts use X-AI-Screener-Id, X-AI-Key-Id, X-AI-Strategy-Id, X-AI-Timestamp, X-AI-Nonce and X-AI-Signature (X-KA-* aliases accepted); duplicate event IDs are idempotent and raw Master keys are never included in payloads.",
      },
      {
        heading: "Connections: Kuber Alpha, DXCC and engines",
        body: "The Connections tab shows default Strategy Factory → Kuber Alpha and Strategy Factory → DXCC connections plus any added engine connections. Each connection records source, destination, direction (ONE_WAY/TWO_WAY/MULTI), protocol, endpoint paths, heartbeat interval/timeout/missed threshold/max retry attempts/alert repeat, auto-reconnect, credential reference and lifecycle status (DISCONNECTED, CONNECTING, AUTHENTICATING, HANDSHAKE_PENDING, ACTIVE, DEGRADED, RECONNECTING, FAILED, DISABLED). For Kuber Alpha use Provision Kuber Alpha Key to create and seal a strategy_builder engine key through the Gateway admin API. For DXCC, import the connectivity x-api-key used for validate/handshake/heartbeat and separately import the **DXCC read-only API key** (x-api-key with scope connectivity:read) via Import DXCC Read-Only Key; it is sealed separately and used only for GET /api/v1/engines/connectivity. Actions: Test connection, Validate key, Handshake, Heartbeat, Reconnect, Restart worker (only this connection worker, never a trading engine), Disconnect, View logs, Copy configuration without secret.",
      },
      {
        heading: "Heartbeat, recovery and persistent alerts",
        body: "Only an authenticated application-level signed heartbeat marks a connection ACTIVE; a live TCP socket alone is not proof of health. Defaults are 5s interval, 3s timeout, 3 missed heartbeats, 10 retry attempts and 60s alert repeat. On failure the monitor records the error and last successful heartbeat, schedules exponential backoff with jitter, revalidates the credential, performs handshake and retries heartbeat. After retry exhaustion the connection becomes FAILED and a persistent popup/dashboard alert repeats every 60 seconds until recovery or authorised resolution. Acknowledging an alert records the acknowledgement but does not suppress monitoring or resolve it. Recovery resolves alerts, records downtime, retries and recovery notification, and is idempotent so no duplicate orders, signals or events are created.",
      },
      {
        heading: "Documentation and security",
        body: "The API Documentation tab (and screener cards) downloads live Markdown and PDF guides for each component and screener generated from the implemented endpoints and protocol, including authentication, handshake canonical strings, heartbeat defaults, retry/recovery, DXCC read-only engine connectivity, error codes, security requirements and Python/JavaScript/C++ examples. Requests are signed with HMAC-SHA256 over METHOD, PATH, sha256(body), identity, key ID, timestamp and nonce; timestamps have a 300-second tolerance and nonces are single-use replay-protected. HTTPS/TLS, least-privilege scopes, tenant owner/client checks and audit logging apply. Connectivity authentication never activates a strategy or places orders — Kuber Alpha still requires normal validation, Master Risk Governance approval and lifecycle controls. Strategy Factory never places orders, shows/imports positions, imports trades or initiates live trading; Vega is read-only informational outputs only.",
      },
    ],
  },
  {
    id: "role-management",
    title: "Roles and Permissions",
    category: "admin",
    order: 2,
    keywords: ["roles", "permissions", "access", "privileges", "rbac", "level", "system role"],
    relatedTopics: ["user-management", "admin-overview", "audit-log"],
    sections: [
      {
        heading: "Role system",
        body: "Strategy Factory uses a hierarchical role model with built-in levels viewer < analyst < trader < risk_approver < admin, plus role records that carry a level and a set of permission flags. The UI uses role checks to hide or disable actions, and the backend guards each protected endpoint with the same role hierarchy. Custom roles let an administrator describe a more specific combination of permissions.",
      },
      {
        heading: "The Roles page",
        body: "`/admin/roles` lists every role with its display name, machine name, description, level and permission chips. Built-in roles show a **System** badge. Each card also shows the number of permissions and a level value. The page header shows the total count and an **+ Add Role** button.",
      },
      {
        heading: "Creating and editing a role",
        body: "Click **+ Add Role** to open the form. Enter a role name (immutable while editing), display name, description and a level between 0 and 100, then toggle permission flags on or off. Save with **Create** or **Update**; the form requires a display name and reports server errors by toast. Review both the level and permissions: the level participates in hierarchy checks, while permission chips grant feature capabilities.",
      },
      {
        heading: "Deleting roles",
        body: "Custom roles have a delete control that asks for confirmation. System roles show the System badge and do not offer deletion, protecting built-in behaviour. Do not delete a role that is still assigned to users without reassigning them first; if the server rejects or the operation fails, the error toast explains why and the list remains consistent.",
      },
      {
        heading: "Security guidance",
        body: "Apply least privilege: only admins need user/role management, only traders/admins should be able to mutate strategies, queue sync or trigger emergency actions, and analysts/viewers should remain read-only. Roles control access to Strategy Factory UI and APIs, not live trading in Kuber Alpha. Review custom roles periodically and record the reason for any permission expansion.",
      },
    ],
  },
];
