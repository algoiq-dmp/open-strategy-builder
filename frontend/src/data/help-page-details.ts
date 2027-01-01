import type { HelpSection } from "./help-types";

/**
 * Detailed page-by-page working playbooks appended to every help article mapped
 * to an application route. Existing articles explain what a page is; these
 * sections explain how to work the page step-by-step, what each action changes,
 * who may use it, and how to diagnose blocked or empty states.
 *
 * The same content feeds the in-app Help Centre and the downloadable Detailed
 * Help PDF (`frontend/scripts/build-help-pdf.mjs`).
 */
export const pageHelpDetails: Record<string, HelpSection[]> = {
  dashboard: [
    {
      heading: "Working the Dashboard step by step",
      body: "1. Sign in; the Dashboard opens as the Factory command deck. 2. Click **New Strategy** to reset the Builder and start from Step 1 (Family). 3. Use the four workflow cards to jump to **Builder**, **Test & Validate**, **Kuber Alpha Readiness**, or the **Strategy Bank**. 4. Use the **Strategy Bank preview** for the latest saved strategies and their readiness/approval stage. 5. The **Kuber Alpha readiness summary** shows readiness scoring and strategies needing sync; open `/readiness` for the full table. Counts and cards come from the live API and show honest loading, empty, or unavailable states rather than invented numbers.",
    },
    {
      heading: "Dashboard permissions, checks and troubleshooting",
      body: "All signed-in roles can view the Dashboard; create/edit/delete actions are restricted in their destination pages to admin or trader, and analyst/viewer stay read-only. If the page shows an API error or zero counts, check **Settings → Server status**, open `/monitoring` for API/database metrics, and refresh (the app uses a 30-second query cache). A 401 redirects to **Sign in**; after re-login use the redirect query parameter to return to `/dashboard`. The Dashboard never activates a strategy or sends orders — execution remains outside Strategy Factory.",
    },
  ],
  login: [
    {
      heading: "Signing in step by step",
      body: "1. Open `/login`. 2. Enter your Login ID or email address and password. 3. Submit. On success the API sets HttpOnly auth cookies and returns your role; the app redirects to the `next` path (for example `/builder?id=...`) or `/dashboard`. Use the account menu in the top bar to open Help or Sign out. Public self-registration is disabled by default; administrators create accounts under **Administration → Users**. Sessions use a short access cookie plus refresh cookie and can be revoked by logout or admin deactivation.",
    },
    {
      heading: "Login security and troubleshooting",
      body: "Five wrong passwords lock the account for 15 minutes; login and registration are rate-limited per IP (default 5/min), so avoid repeated retries. If you see **Invalid credentials** verify email/username and Caps Lock. If you are redirected back to login repeatedly, confirm cookies are enabled and the site/API origins match (localhost vs 127.0.0.1 vs LAN IP use matching ports 8030/8031). An inactive account cannot sign in until an admin reactivates it. Role changes take effect on the next login/session refresh. Never share passwords; use the ignored local env/secret channel for admin operations.",
    },
  ],
  about: [
    {
      heading: "What to check on the About page",
      body: "Read **About Strategy Factory** for the product scope: author, validate, test, prepare and publish strategies to Kuber Alpha. Use the calls to action to open the **Strategy Builder**, **Documentation**, and **Help Centre**. This page is public and works before login. It explains the Stage 2 boundary: Strategy Factory owns configuration, testing, readiness and sync; Kuber Alpha owns runtime execution, orders and positions; Gate 4 is a separate management sign-off.",
    },
    {
      heading: "Using About as a working reference",
      body: "Use this page when onboarding a new trader, analyst or developer: confirm they understand the build → test → approve → sync lifecycle and that **LIVE APPROVED** in Strategy Factory is not Gate 4 activation or live order permission. If links do not open, verify you are on the current host/port (`http://localhost:8030` or LAN host). For task instructions see the page-specific help in the Help Centre or download the Detailed Help PDF from the Help panel / Documentation hub.",
    },
  ],
  guidelines: [
    {
      heading: "Applying guidelines while building a strategy",
      body: "Treat `/guidelines` as the pre-flight design checklist: use defined-risk structures where possible, size positions from capital and stop loss, keep hedges in proportion, check liquidity and expiry, and write deterministic entry/exit rules in the Builder. Map each guideline to a Builder step — family and legs (Steps 1–2), entry rules (Step 3), strike/hedge (4–5), adjustments (6), risk/exit (7–8), journal and outputs (9–10). Save and run **Test & Validate** before requesting approvals.",
    },
    {
      heading: "Limits, permissions and follow-through",
      body: "Guidelines are advisory design guidance, not legal, tax or investment advice, and do not replace the automated test suite, daily checklist, approval gates or risk-owner sign-off. Anyone may read the public page; configuration changes require admin/trader. After applying changes, return to the Saved Strategy details or Strategy Bank to verify persisted values, then run tests and use **Approval Centre**; a new configuration hash never inherits old approvals.",
    },
  ],
  "docs-hub": [
    {
      heading: "Using the Documentation hub and Detailed Help PDF",
      body: "1. Open **/docs** from the sidebar or profile menu. 2. Search documentation with keywords, or browse category cards (Overview, Builder, Strategies, Compiler, Templates, Backtesting, Knowledge, Concepts, Integration & Operations). 3. Click a card to open `/docs/<slug>`. 4. For page-specific working instructions open the in-app Help Centre (`?` button or the help icon beside each page title); every page has a detailed article with step-by-step usage and troubleshooting. 5. Download the **Detailed Help PDF** from the Documentation header or Help Centre to read every page help article offline.",
    },
    {
      heading: "Choosing between docs, help and live status",
      body: "Long-form Documentation articles explain concepts and architecture; Help Centre articles explain the exact page you are on and include the latest approval/testing/backtest behaviour; live status (readiness score, sync outbox, approvals, health) should always be checked on `/readiness`, `/testing`, `/strategies`, `/monitoring` or `/settings`. If docs and the live UI disagree, trust the API-driven screen and report the outdated doc. Docs are read-only and never change a strategy or approval.",
    },
  ],
  "docs-article": [
    {
      heading: "Reading and applying a documentation article",
      body: "Each `/docs/<slug>` article opens with a title and description, followed by ordered sections with headings and body text (and optional code blocks). Use the back link or breadcrumb to return to the hub, copy code blocks where provided, and follow links to related pages. When applying a guide, compare its steps with the actual screen; persistence happens only through the page Save/Update/Submit action and the server response toast.",
    },
    {
      heading: "When documentation is missing or stale",
      body: "Some features deliberately separate concepts from operational rules. For the current behaviour of a page always check the matching Help Centre article and its Detailed Help PDF appendix. If a docs link is broken or a topic is missing, use the search on `/docs`, or open the Help Centre search. Do not treat a documentation example as approval to activate a strategy or place orders; Gate 4 and live trading remain separate and unsigned.",
    },
  ],
  "knowledge-base": [
    {
      heading: "Working in the Knowledge Base step by step",
      body: "1. Open `/knowledge`. 2. Use the category sidebar (STRATEGY, PATTERN, RULE, LESSON, TEMPLATE, ARCHITECTURE, MISTAKE) or search to find entries. 3. Select an entry to read its formatted body, tags and related content. 4. Use **New Entry** to add a title, category, tags and markdown-style body (trader/admin write roles); submitting stores the entry through the API. 5. Use the **Seed** action to populate the bundled starter entries when the base is empty. Deletion requires confirmation and admin permission.",
    },
    {
      heading: "How knowledge supports strategy work",
      body: "Knowledge entries help you choose families, avoid common mistakes and document rationale; the Builder can include chosen knowledge in generated strategy documentation. Treat entries as reusable notes, not validated signals: they do not change risk limits, approvals or execution. If the backend is unavailable the page falls back to the bundled seed with an offline indicator; new entries may not persist until the API is reachable. After saving entries refresh the list, and verify production access via **Settings → Server status**.",
    },
  ],
  strategies: [
    {
      heading: "Managing the Strategy Bank step by step",
      body: "1. Open `/strategies` to see every saved strategy with status, family, version, risk, leg/rule/adjustment counts, owner and readiness stage. 2. Search, filter, sort by clicking column headers, or drag rows to set your preferred order (stored locally). 3. Row actions: **Edit** opens `/builder?id=...`; **View** opens the read-only `/strategies/<id>/docs` dossier; **Test & Validate** opens `/testing/<id>`; **Delete** asks for confirmation and calls `DELETE /api/strategies/:id` (owner/admin only). 4. Header actions: create a new strategy, open Kuber Alpha Readiness, export the bank to CSV/PDF, or open the audit/activity drawer. Analyst can view; admin/trader can create/edit/delete.",
    },
    {
      heading: "Bank statuses, versions and troubleshooting",
      body: "Saving from the Builder creates/updates a strategy with status **DRAFT** and an append-only version snapshot; READY/ACTIVE transitions require the Master Risk Governance contract to be complete, validated and approved. Deletion is owner/admin only and refuses when linked history blocks it. If a row shows stale values, refresh or re-open the item; the list is normalised from API rows (market/risk/counts) rather than mock data. Legacy demo rows were repaired and retain canonical IDs. Use the row **Activity** or `/versions` to inspect the audit trail; nothing in the Bank activates live trading.",
    },
  ],
  "strategy-details": [
    {
      heading: "Reading a strategy dossier step by step",
      body: "1. Open a strategy from the Strategy Bank name link (`/strategies/<id>/docs`). 2. Review the header (name, family, version, status, owner, updated time) and action links: **Edit in Builder**, **Test & Validate**, **Kuber Alpha Readiness**. 3. Read sections for market/eligibility, legs, entry rules, strike, hedge, adjustments, risk/stop loss, exit, position sizing/portfolio, journal and raw JSON. 4. Use this read-only view to verify what was actually saved before testing or approval; return to the Builder to edit.",
    },
    {
      heading: "Why a section may look different or empty",
      body: "Legacy rows are normalised on load; a strategy with no entry rules/adjustments shows an empty section rather than invented data. Raw JSON is the persisted source used by canonical export and testing. If values appear missing after an edit, verify the Save toast succeeded and reload; if API load fails check `/monitoring` and Settings server status. This dossier is read-only and never triggers tests, approvals, sync or trades; use the linked pages for actions.",
    },
  ],
  "kuber-alpha-readiness": [
    {
      heading: "Raising readiness step by step",
      body: "1. Run **Test & Validate → Test All** so the latest ALL-scope run matches the current config hash (76/76 tests, PDF+MD reports and screenshots). 2. In a live market session (IST weekday 09:20–15:30) run **Morning Check** so the daily 20-item checklist passes with a fresh tick ≤5 seconds. 3. Open **Approval Centre** (`/testing#approval-centre`): developer sign-off (admin/trader), independent QA by a different admin/analyst account, PAPER approval, re-run daily check if needed, then optional manual admin LIVE approval. 4. Queue/retry sync; confirm outbox **SENT** and link **IMPORTED** with reconciliation clean. 5. Watch the readiness score rise from capped states to ~99–100; the score is advisory and never activates a strategy.",
    },
    {
      heading: "Understanding score caps and sync troubleshooting",
      body: "The 0–100 score combines Tests (35), Health (20), Safety calibration (15), Sync (20) and Import link (10). Caps apply: emergency stop 20; BLOCKED/test override 40; critical bug or rejected sync 50; retrying/unknown sync or non-PASSED daily check/health override 60; raw score is capped at 40 while release status is BLOCKED or daily check fails. Sync statuses: PENDING/PROCESSING/QUEUED, SENT/SYNCED, FAILED/RETRYING, DEAD_LETTER/REJECTED. If queue/retry fails, check Kuber Alpha base URL/login/service credentials in **Settings**, API health, and the outbox error; resolve and retry. Import never activates strategies and Gate 4 remains separate.",
    },
    {
      heading: "Route A mapping, canonical deployment and alignment status",
      body: "Below the readiness table, the **Route A mapping & canonical deployment** operator panel lets admin/trader users configure the explicit ownerSubLogin/sourceId/externalStrategyId mapping (audited) and, only while canonical push is enabled in PAPER, queue/process/retry canonical S6 pushes, refresh remote status and reconcile mappings against Main Kuber Alpha. It has no strategy activation, order, position or execution control; flags remain OFF by default and action buttons stay disabled while the flag is OFF. The **Route A alignment (read-only)** status panel below shows the environment badge (Disabled / Enabled PAPER / Configuration invalid), the five flag badges, contract status, configuration errors and gates/blockers, canonical mappings, recent signal outbox rows, return events and source intake events. Press **Refresh** if needed; missing/unreachable status shows an explicit unavailable message with Retry rather than mock values.",
    },
  ],
  "builder-overview": [
    {
      heading: "Working through the 10 Builder steps",
      body: "1. Choose **New Strategy** or open `?id=<strategyId>`. 2. Move with **Next/Back** (Next validates the current step and shows errors) or click the wizard sidebar to jump to any step. 3. Complete Family -> Legs -> Entry Rules -> Strike -> Hedge -> Adjustments -> Risk Rules -> Exit -> Journal -> Outputs. 4. **Save draft** stores the current configuration as DRAFT via the API (create first time, update after) and records an append-only version + MANUAL rule-template mirror; incomplete drafts are allowed and clearly labelled, and the header shows Saved/Unsaved. 5. **Finish & Save** runs full validation across all 10 steps first: if any step has errors it lists them, does not save, and does not leave the Builder; when all 10 steps pass it saves and returns to Strategy Bank. 6. Use **Import** for a strategy package ZIP, or **Package/Compile** on Outputs.",
    },
    {
      heading: "Builder validation, permissions and recovery",
      body: "Admin/trader can create and edit; analysts can view. Owner/admin rules protect updates/deletes. The Builder auto-saves a local draft (`osf-auto-save`) and warns before leaving; API errors show a toast/error panel and do not pretend to save. Auto-save localStorage is per-browser and never substitutes for server Save. Configuration edits change the approval hash and trigger affected regression where applicable; previous approvals/versions are not inherited. If a strategy fails to load, check the URL id and API health; legacy configs are normalised by the mapper. Use **/versions** for rollback (rollback always becomes DRAFT).",
    },
  ],
  "builder-import": [
    {
      heading: "Importing a package step by step",
      body: "1. Open `/import` or use the Builder **Import** button. 2. Select a Strategy Factory package ZIP (JSON configs + Markdown documents) exported earlier. 3. The client parses and validates the package, normalises its shape and reports errors/warnings; on success it loads the strategy into the Builder (Builder import loads unsaved with `markSaved: false`, so press **Save** to persist a new DRAFT). 4. Review every step, especially legs/rules/risk, before saving. 5. Use `/import` for the standalone import-and-open workspace; a successful import is a new local draft, not a new version of an existing strategy unless you open/save an existing strategy explicitly.",
    },
    {
      heading: "Import validation and troubleshooting",
      body: "Only valid ZIP packages generated by Strategy Factory are accepted; plain JSON, corrupted archives, missing config files or incompatible shapes return explicit errors and nothing is saved. Warnings mean legacy fields were normalised or optional sections are absent — check the resulting Builder steps. Importing never syncs, approves or activates a strategy; after saving a DRAFT, run tests and use Readiness when ready. If the import button does nothing, verify the file extension/archive and browser console/API health; try the other import surface.",
    },
  ],
  "strategy-testing": [
    {
      heading: "Working Master Control and Approval Centre step by step",
      body: "1. Open `/testing`. 2. **Test All** runs the complete suite for selected/all strategies (bounded concurrency); **Morning Check All** runs the 20-item pre-market check. 3. In **Approval Centre — Pending & Given**, review the summary tiles and choose **Pending** / **Approval given** / **All**; each row shows Dev/QA/PAPER/LIVE chips as Pending or Given and lists blockers. 4. Click a row action — Dev sign-off, QA approve, PAPER approve or LIVE approve — or use **Bulk give approval** for all eligible strategies for that stage. Success shows **Approval given ✓** and refreshes counts/tabs. 5. Use **Emergency Stop** to freeze a strategy/all and **Refresh** to reload. Reports download from Report Centre; Bug Monitor lists open bugs.",
    },
    {
      heading: "Approval rules and troubleshooting on Master Control",
      body: "Roles: developer sign-off/PAPER = admin or trader; QA = admin or analyst and a **different account** from developer sign-off; LIVE = admin only, manual, after PAPER + passing daily check. PAPER/LIVE require tests matching current config hash, no blocking failures/critical bugs and a fresh PASSED daily check (live tick ≤5s in IST session). Buttons disabled with reasons show exactly what is missing; API errors show blockers. Approval is hash-bound: config edits invalidate old approval; a new run/re-test is needed. Passing approvals never activates live trading; Gate 4 remains separate. If the cache lags after a click, press Refresh.",
    },
  ],
  "strategy-testing-detail": [
    {
      heading: "Running approvals for one strategy step by step",
      body: "1. Open `/testing/<id>`. 2. Confirm the latest run is current (76/76 pass, health/score, reports) — if not run **One-Click Test All**. 3. Run **Morning Check** during a fresh market tick; review any failed 20-item entries and corrective actions. 4. Use the **Release Approval System** card: enter optional notes, click **Developer sign-off**, have a different admin/analyst account click **QA approve**, re-run morning check if needed, then **Paper approve (validated)**, and finally admin **LIVE approve** after PAPER + passing daily check. Each completed stage shows ✓ Given with actor/time; success toast says **Approval given ✓**. 5. To approve many strategies at once use the linked **Approval Centre (all strategies)**.",
    },
    {
      heading: "Diagnosing blocked approvals and report issues",
      body: "Blocked states: still testing/failed tests or critical override (fix and re-run); daily check failed due stale/disconnected data (wait for fresh live session and rerun; approval-only failure clears after PAPER); same account used for QA (switch to a different admin/analyst account); open critical/high bug (resolve via bug register after passing retest); emergency stop active (use controlled reset); stale test hash (re-run tests). Approval buttons disable when prerequisites fail and tooltips explain why; API error toasts include blockers. Reports are immutable/versioned under the strategy folder; downloads work from Report Centre. Sign-off never starts a strategy or sends orders.",
    },
  ],
  "ai-builder": [
    {
      heading: "Building a strategy with AI step by step",
      body: "1. Open `/ai-builder`, create a new session, choose language (auto/en/hi/gu). 2. Describe the idea in plain language (underlying, direction, risk, expiry, entry/exit idea) and optionally attach text/PDF/DOCX/CSV/images (OCR/text extraction). 3. Answer all pending clarifying questions — the assistant must ask for missing mandatory fields (such as expiry and max loss) and never invents them. 4. Review the live preview: 21-field requirement checklist with source badges (You/AI suggestion/Default/Missing), legs, risk, assumptions/warnings, validation, and explanation. 5. Use **Modify Strategy** to change parameters (new generation), **Approve & Create Strategy** to record an approval hash and save, or reject. When validation reports critical warnings (missing exit rule, defaulted quantity, assumption not reflected in entry conditions), tick the acknowledgement checkbox before approving. 6. Saved strategies are DRAFT AI_ASSISTED with an AI template (never live); the save also derives a riskPolicy from the AI risk limits and writes a default disabled Kavach adjustmentPlan, while Master Risk Governance still has to be completed in the manual builder before activation or readiness. 7. Attachments: removing an attachment deletes the stored file record only; extracted text already sent in a chat message remains in conversation history. The attachment strip shows attachment count and total stored KB.",
    },
    {
      heading: "AI permissions, interpreter and limits",
      body: "Chat is available to signed-in users; approval and saving require admin/trader and an APPROVED configuration matching the latest generation hash. The API uses DeepSeek/LLM when configured, otherwise the deterministic local parser (labelled `local`); the LLM is treated as untrusted input and user values override AI suggestions. Backtesting is **not** executed (`executed: false`) and no profitability claim is made. Critical fields are asked, never fabricated. Saved conversations/generations are immutable; to edit a saved strategy use Builder (`/builder?id=...`) or start a new conversation. Attachments have size/type limits; OCR errors appear as warnings. Extracted attachment text is stored with the conversation and listed with count/byte usage; deleting the attachment record does not rewrite prior chat messages.",
    },
  ],
  "external-sources": [
    {
      heading: "Registering and using an external source step by step",
      body: "1. Open `/external-sources`. 2. Register a source: name, provider profile (Aalap or declarative HTTP), base URL/endpoints, login ID/password/API key/webhook secret, and settings; save. Credentials are sealed write-only and never returned by the API. 3. Click **Test connection**, then **Sync** to populate the catalog of external strategies. 4. Open the source detail to bind a saved **Rule Template** to each catalog strategy (configure once). 5. Copy the webhook URL/signing secret into the provider, or enable polling; enable the source. Incoming signals are parsed, validated and mapped; unmapped or risk-rejected signals are held with a reason for review. Admin/trader mutate; analyst read-only.",
    },
    {
      heading: "External source troubleshooting and boundary",
      body: "Missing endpoints return coded configuration errors (no guessed URL). Connection failures show provider/auth/SSRF validation messages; verify base URL is on the allowed origin/private network, credentials were re-entered (write-only), and the webhook secret matches. Catalog sync may be incomplete when the provider does not support complete listings (never auto-retires unseen strategies). Signals with missing execution fields or unmapped strategies are held; bind a template or fix provider payload and replay. Strategy Factory never executes orders: external sources stop at canonical mapping/sync; Kuber Alpha owns execution. Check `/monitoring` and Settings server status if API calls fail.",
    },
    {
      heading: "Reading the Route A binding and source blockers",
      body: "Check the **Route A** column on `/external-sources`: it tells you whether the source has no Route A binding, a disabled binding, a PAPER-only test source binding or an enabled Route A binding, and repeats the connector matrix status. Open the source detail and read the **Route A binding & connector matrix (read-only)** card for sourceId, sourceType, ownerSubLogin, allowlist count, polling, execution defaults and the exact owner blocker. Aalap remains config-only and Stock Options, Spread Watch and Delta Screener remain blocked on their owners until contracts and credentials arrive; the paper test source is labelled and never counted as a real connector. Route A intake requires PAPER mode and explicit flags, and this information never activates or orders anything.",
    },
  ],
  "external-sources-detail": [
    {
      heading: "Working the source detail tabs step by step",
      body: "1. Open a source from `/external-sources`. 2. **Catalog** lists discovered external strategies with mapping status; click **Configure rules** to create/open a Rule Template, or bind an existing template in **Mappings**. 3. **Mappings** show external strategy → saved template + version; add or deactivate mappings as needed. 4. **Signals** lists inbound records with status, direction, trade reference and failure reason; use **Replay** after fixing a held signal (forwarded/mapped records replay idempotently). 5. Edit the source to rotate credentials, endpoints, webhook mode, or enable polling; changes are audited. Read-only analysts can inspect; writes need trader/admin.",
    },
    {
      heading: "Why a signal is held and how to recover",
      body: "Common hold reasons: **no active mapping** for the external strategy, missing risk/template controls, risk guard rejection (lots/capital/exposure/daily loss/instrument allow-list), unknown exit reference, or unsupported provider payload shape. Open the signal detail to inspect the redacted payload and failure code; fix the mapping/template/provider setting, then Replay. Duplicate provider deliveries are idempotent; partial exits close only named legs. Catalog entries never retire automatically unless complete catalog sync is enabled. If the catalog is empty, run Sync and verify provider endpoints in settings; credentials remain write-only.",
    },
    {
      heading: "Verifying Route A binding on the detail page",
      body: "Scroll above the Catalog and Mappings tabs to the **Route A binding & connector matrix (read-only)** card. It shows the binding state badge, the connector matrix label and blocker, and chips for sourceId, type, ownerSubLogin, allowlist size, polling, paper test source and any execution defaults. If the binding request fails, the card shows an explicit unavailable message. The card has no edit, activation or order controls; credentials are never shown here, and Route A flags remain OFF unless explicitly enabled for PAPER by an operator.",
    },
  ],
  "rule-templates": [
    {
      heading: "Creating and activating a Rule Template step by step",
      body: "1. Open `/rule-templates`. 2. Create a template for an external strategy (source + externalStrategyId) or for a manual strategy mirror; give it a name/code. 3. Set at least one risk control (limits positive) and optional execution policy (default MARKET/LIMIT) plus other configuration; save. Editing risk fields appends a new immutable configuration version; metadata-only edits keep the version. 4. Use **Activate** to make a template bindable by new signals, or **Deactivate** to stop new bindings without touching open instances. 5. Open **History** to inspect versions/snapshots. Changes are audited; admin/trader edit, analyst reads.",
    },
    {
      heading: "Rule Templates versus Templates / Library and troubleshooting",
      body: "Rule Templates are the active reusable configuration for signal ingestion (Mode 1/2) and manual mirrors; the legacy `/templates` page only lists adjustment templates and `/library` is read-only READY/ACTIVE strategy browsing. Duplicate template codes return 409 — choose a unique code. Templates must have a risk control; an archived/legacy template cannot be edited; manual-mode templates remain DRAFT until approved. Editing a template never changes an already-open instance's stored version. If a signal is held for missing mapping, bind the correct active template on the source detail page, then replay.",
    },
  ],
  templates: [
    {
      heading: "Using the Templates page",
      body: "1. Open `/templates` to browse the read-only legacy adjustment-template catalogue (`GET /templates` returns `TemplateItem[]`). 2. Use the search box (name/description/action) and Type filter (Strategy/Adjustment) to narrow rows. 3. Cards are non-clickable informational articles: no cursor/hover affordance and no edit/delete controls; only real fields (description, action, priority, enabled) are shown — usage/rating/author/market are not fabricated. 4. Use **Manage Rule Templates** (`/rule-templates`) for active reusable rule configuration, or **Adjustment Studio** (`/adjustments`) for adjustment templates. If empty, the empty state links to Rule Templates.",
    },
    {
      heading: "Templates, Rule Templates and Library — what to use",
      body: "Templates (`/templates`) = read-only legacy adjustment-template catalogue (no fake usage/rating metrics; no click affordance); Rule Templates (`/rule-templates`) = active mode-1/mode-2 configuration with versions, risk controls and activation; Library (`/library`) = read-only READY/ACTIVE strategy catalogue with dossier links; Strategy Bank (`/strategies`) = your saved strategies with full actions. If the list is empty there may be no seeded adjustment templates yet; if unavailable, retry and check API/server status. This page never changes strategies or places orders.",
    },
  ],
  library: [
    {
      heading: "Using the Strategy Library page",
      body: "1. Open `/library`; tabs show **Strategies**, **Components**, and **Rules** counts from the `LibraryItem[]` array returned by `GET /templates/library`. 2. Strategy items are READY or ACTIVE saved strategies with real fields: name, category (category or family), market derived from marketSelection indices/stocks, optional complexity (riskProfile), description, status and tags. Components/Rules are empty unless supplied by the API. 3. Click a Strategy card to open its read-only dossier `/strategies/<id>/docs`; use Strategy Bank or Builder for edits/tests. 4. If the API is unavailable the page shows **Library unavailable** with Retry; non-array payloads are guarded and render the honest empty state instead of crashing.",
    },
    {
      heading: "Library limitations and related surfaces",
      body: "The Library does not create, edit, approve or sync strategies; it is not the Strategy Bank and contains no generated packages. Use **Strategy Bank** for all saved strategies, **Templates** for legacy adjustment templates, **Rule Templates** for active reusable rules, and **Backtesting/Testing** for validation. Loading/empty states are honest; refresh after creating strategies or check API health/console if the catalogue is empty.",
    },
  ],
  compare: [
    {
      heading: "Comparing strategies step by step",
      body: "1. Open `/compare`. 2. Choose two or more strategies from your saved bank if the selector is available; otherwise navigate from Strategy Bank rows to review side-by-side details. 3. Compare family, legs, entry/exit rules, risk/stop loss, capital sizing and readiness/approval stage. 4. Use this view for design reviews before editing; changes must be made in Builder and re-tested. The page is read-only and never modifies either strategy.",
    },
    {
      heading: "Compare limitations and what to check instead",
      body: "Comparison is advisory and does not replace test reports or risk governance. Two strategies with similar legs may differ in entry rules, adjustment plan, safety config, version or governance status; open each dossier and `/testing/<id>` to verify. Legacy/incomplete rows may redirect to Strategy Bank. If data is not displayed, check `GET /api/strategies` availability via Settings/monitoring; no fallback mock strategies are invented.",
    },
  ],
  compiler: [
    {
      heading: "Running a compiler session step by step",
      body: "1. Open `/compiler/sessions`; click **New Session** (or open an existing session). 2. Provide a name/requirement or open `/compiler/sessions/<id>` to work in the conversation workspace. 3. Use the session to structure requirements, architecture and rules, then load the result into the Builder for final editing. 4. Compilation from the Builder **Outputs** step (or session workspace) validates strategy JSON/packages, checks DNA/leg consistency and produces an ExecutionObject; compiled objects are listed under `/compiler`/executions where supported. 5. Review validation errors/warnings and fix in the Builder; save the strategy through normal Builder Save.",
    },
    {
      heading: "Compiler sessions troubleshooting and limits",
      body: "A session is a design aid, not approval or execution: compiled output does not imply tests passed, governance approved or sync queued. Incomplete Builder configurations produce explicit validation errors; do not bypass them. Session state is API-backed when online; if sessions fail to load check API health/Settings. The legacy execution portal is retired under Stage 2 — Strategy Factory does not place orders from compiled objects; use Kuber Alpha Readiness to prepare publishable strategies for Kuber Alpha.",
    },
  ],
  "compiler-session": [
    {
      heading: "Working inside a compiler session",
      body: "1. Open `/compiler/sessions/<id>` from the sessions list. 2. Read the prompt/requirement context and answer or refine in the workspace input; generated drafts appear in the workspace with assumptions/warnings. 3. Use **Load into Builder** or copy the generated structure into `/builder` to configure legs, rules, strike/hedge/risk/exit properly. 4. Save in Builder as DRAFT; run tests and approvals separately. Session content is never auto-activated.",
    },
    {
      heading: "Session limits and troubleshooting",
      body: "Compiler sessions do not call LLM unless configured and do not replace the AI Builder or Master Risk Governance. Generated configurations may be partial; always verify all 10 Builder steps and run Test & Validate. If the session is missing, return to `/compiler/sessions` and create a new one; if save/load fails check API health and retry. Session drafts do not inherit approvals and are not synced to Kuber Alpha until saved and queued through Readiness.",
    },
  ],
  backtesting: [
    {
      heading: "Running a synthetic backtest step by step",
      body: "1. Open `/backtest`; select a saved strategy. 2. Choose start/end dates, initial capital, position size, **Commission Type** (FLAT ₹ per lot per side or PERCENT of premium per side) and **Commission per Leg**, plus **Slippage Type** (POINTS per unit or PERCENT of leg price) and **Slippage**. 3. Click **Run Backtest**. 4. Review results: Total Return, Max Drawdown, Sharpe/Sortino, Win Rate, Profit Factor, **Total Fees**, **Total Slippage**, equity curve and trade log (entry/exit, reason, net PnL, return). Costs are applied per leg on both entry and exit, adverse to BUY/SELL, using a synthetic 50-unit lot; stop/target use net PnL after costs. 5. Change cost settings and rerun to compare; repeat runs are deterministic.",
    },
    {
      heading: "Backtest metrics, limitations and troubleshooting",
      body: "This engine uses deterministic **SYNTHETIC PATHS**, not historical market data; results cannot prove historical performance, execution safety, connectivity or broker fills. Metrics include total trades, win rate, profit factor, avg win/loss, max consecutive wins/losses, annualized return, Sharpe/Sortino, drawdown, return over max drawdown, fees and slippage. Unsupported configured stop/exit rules are listed in appliedRules.unsupportedConfiguredRules and are not simulated. Errors show a **Backtest Failed** panel; common fixes: select a saved strategy, ensure end date ≥ start date (range ≤10 years), and non-negative finite slippage/commission. Use Test & Validate for safety/governance gates.",
    },
  ],
  connectivity: [
    {
      heading: "Using API & Connectivity step by step",
      body: "1. Open `/connectivity` (admin/trader/analyst read; admin writes). 2. **Overview** shows engine/identity/connection KPIs, active/healthy counts, alerts and boundary banner. 3. **API Keys**: create identity/key, copy the one-time secret immediately, test, rotate (grace window), disable/enable or revoke. 4. **Screeners**: register a screener, issue Master API keys, create N strategies with provenance, inspect events and download MD/PDF docs. 5. **Connections**: configure Kuber Alpha/DXCC endpoints/policy, provision/import sealed credentials, run validate/handshake/heartbeat/reconnect/disconnect or restart worker, review logs and broker alerts. 6. **DXCC Engine Live Status** shows read-only engine states (LIVE/DEGRADED/STALE/DISCONNECTED/NOT_CONFIGURED); refresh reads DXCC without probing or changing engines. 7. **Alerts/Audit/Docs** support ack, resolve and documentation export (MD/PDF).",
    },
    {
      heading: "Connectivity security, alerts and troubleshooting",
      body: "Secrets are AES-256-GCM vault-sealed and never returned in plaintext; key secrets are shown once. Signed inbound requests use HMAC headers, timestamp tolerance and single-use nonce replay protection; keep client clocks synced. Persistent alerts repeat until an authorized admin resolves them; acknowledging does not clear the cause. If a connection is DISCONNECTED, check base URL/network/credentials in the connection or Settings, run Test/Validate, inspect logs and restart the worker only if policy allows. DXCC reads are read-only and may use legacy session fallback if v1 is unavailable. Boundary: no live trading, positions or order placement in Strategy Factory; Vega outputs are informational only.",
    },
  ],
  versions: [
    {
      heading: "Inspecting versions and rolling back step by step",
      body: "1. Open `/versions`. 2. **Versions** lists append-only snapshots created with strategy mutations; select a version to inspect change notes, metadata and snapshot fields. 3. **Compare** compares selected version metadata/snapshots side by side. 4. **Rollback** restores the chosen snapshot inside a transaction and records the rollback as a new version; restored READY/ACTIVE is always downgraded to DRAFT and risk-governance approval/validation is reset so it must be re-approved. 5. **Audit Log** lists server-recorded mutations with user/time. Trader/admin can rollback; analyst reads; owner/admin authorization applies.",
    },
    {
      heading: "Version history limitations and troubleshooting",
      body: "Versions are recorded on server create/update/leg changes; unsaved Builder local auto-save is not a version. Rollback does not restore an old approval or test report as current for the restored config — the restored configuration has a new hash and needs fresh tests/approvals. Legacy snapshots without legs restore strategy fields only; current schema v2 includes legs. If rollback is blocked, confirm you own the strategy or are admin and that API/database are reachable; check the Audit Log for the recorded action. Rollback never activates a strategy or syncs/approves automatically.",
    },
  ],
  "adjustment-studio": [
    {
      heading: "Creating adjustment templates step by step",
      body: "1. Open `/adjustments`. 2. Click **New Template** (or edit an existing row). 3. Enter name, type, action and action parameters (valid JSON object), target (entire portfolio or selected legs), priority, max executions, cooling period, dependencies and trigger/conditions (shared rule-group object with AND/OR/NOT rules). 4. Save; the template is persisted in the adjustment-template table. 5. Use row actions to edit/delete (admin) or toggle enabled; search/filter to find templates. In the Builder, Strategy Step 6 edits the strategy's own adjustments/adjustmentPlan directly.",
    },
    {
      heading: "Adjustment rules, safety and troubleshooting",
      body: "Adjustment templates are configuration only: Strategy Factory does not execute adjustments or orders. At runtime Kuber Alpha evaluates strategy adjustments/adjustmentPlan, while Kavach Adjustment Rules monitor Greeks/price and send alerts (no orders; legacy hedge execution frozen). Ensure JSON parameters are objects, not arrays/strings, and dependencies do not create self/cyclic references; validation errors show next to the field. Changes trigger regression/test-hash invalidation where configured and require re-approval before publish. Use the Builder Risk/Adjustment steps and documentation for the active strategy; keep legacy templates consistent with your risk policy.",
    },
  ],
  "settings-guide": [
    {
      heading: "Working with Settings step by step",
      body: "1. Open `/settings`; the sticky section rail tracks Appearance, Validation defaults, Administration, Server status, and Kuber Alpha connection. 2. **Appearance** toggles dark/light theme, UI density and focus mode (also keyboard shortcuts). 3. **Validation defaults** control save validation/exit-requirement preferences stored locally/account profile; changes affect Builder prompts, not server governance. 4. **Administration → Kuber Alpha connection** (admin only): enter base URL, username, password and shared service API key; secrets are write-only/sealed; save then click **Test two-way handshake** to verify login plus SF→KA and KA→SF signed calls. 5. **Server status** reflects API health/readiness; integration settings show last saved/updated metadata without secrets.",
    },
    {
      heading: "Settings troubleshooting, roles and security",
      body: "Non-admin users see no write controls for integration/security sections. If handshake fails, verify Kuber Alpha base URL (LAN/local), admin login credentials and shared service ID/key match both apps, and Gateway health/API is reachable; save first if you edited fields. Stored secrets are vault-sealed and never displayed; re-enter to change, and rotate via the integration secret workflow when needed. Env values seed settings only when no saved config exists; saved config overrides env. Appearance/focus settings are browser-local. Never put real credentials in chat/repo; use ignored local env or the settings form.",
    },
  ],
  "admin-overview": [
    {
      heading: "Using the Administration hub step by step",
      body: "1. Sign in as admin and open `/admin`. 2. Use cards to reach **User Management** (`/admin/users`), **Roles & Permissions** (`/admin/roles`), **Settings**, **Monitoring** (`/monitoring`), **Audit logs**, and connectivity operations. 3. Review system/metrics health, active users and audit events; drill into specific admin tasks. 4. Use roles/users pages for account lifecycle; use Settings for Kuber Alpha/integration configuration. 5. Keep admin accounts limited and audited.",
    },
    {
      heading: "Admin permissions, safeguards and troubleshooting",
      body: "Admin-only routes return 403 for non-admin; analysts/traders may access some read-only lists but cannot mutate users/roles/settings. The system prevents deleting or demoting the last active admin and deleting admin users. Role changes/deactivation invalidate the JWT user cache immediately; if a user still sees stale access, have them log out/in. Backend errors include codes (`ADMIN_LAST_ACCOUNT`, validation) shown as toasts. Never share admin credentials; rotate local test passwords before production.",
    },
  ],
  "user-management": [
    {
      heading: "Managing users step by step",
      body: "1. Open **Administration → Users** (`/admin/users`). 2. View the user table (search/filter; select a row to open the detail pane). 3. **Create user**: enter email, name, password, role (viewer/analyst/trader/risk_approver/admin) and desk; submit; the API hashes the password and returns the created user. 4. **Edit**: change role/desk or toggle active/inactive from the detail pane; changes are audited and invalidate that user's session cache. 5. **Delete**: confirm; admin users are protected from deletion and the last active admin cannot be removed/demoted.",
    },
    {
      heading: "Access troubleshooting and lifecycle",
      body: "If a user cannot sign in: verify active status, correct Login ID/email, and that the account is not locked (5 failed logins lock for 15 minutes). Role changes take effect after cache invalidation/next request; token version/logout revokes sessions. Passwords use bcrypt; never communicate them in chat/docs. Use least-privilege roles: viewer read-only, analyst read+QA, trader create/edit/PAPER, risk_approver governance approval, admin full. For QA independence, create a separate analyst/admin account rather than reusing the developer account.",
    },
  ],
  "role-management": [
    {
      heading: "Managing roles and permissions step by step",
      body: "1. Open **Administration → Roles** (`/admin/roles`). 2. Review the role list (admin, trader, analyst, risk_approver, viewer plus custom roles) with level and permission flags. 3. **Create role**: name, level and permission set; submit. 4. Select a role to edit details/permissions; save; changes affect users holding that role on their next request/cache refresh. 5. **Delete** removes a role only when safe; system/seed roles and roles in use should not be deleted. The API validates known role names for users.",
    },
    {
      heading: "How authorization actually works",
      body: "Endpoints use explicit role decorators and the hierarchical RolesGuard (viewer < analyst < trader < risk_approver < admin, with required role lists applying the minimum level, so higher roles inherit lower-level access); some services add exact-role checks (for example testing approvals and risk governance). Frontend controls hide/disable buttons for the current role, but the server is authoritative and returns 401/403 on violations. Risk approver separation for risk governance is enforced by maker-checker (last editor/owner cannot approve). Unknown role names return Forbidden. Check audit logs after changes; avoid broadening admin role casually.",
    },
  ],
};
