# UI/UX Page Audit — 10 Suggestions per Page

**Date:** 02 January 2027
**Scope:** Every page route under `frontend/src/app/**/page.tsx` (application pages, public/marketing surfaces, and redirect/legacy routes).
**Method:** Source-level audit of layouts, titles, headers, cards, tables, forms, loading/empty/error states, role gating and responsive behavior; cross-checked against live routes where useful.

## Global change already applied: descriptions moved behind “i”

The permanent explanatory subtitle under page titles was removed from the standard title block and moved into a clickable/hoverable **i** info control:

- `PageHeader` now renders an **i** button beside the title when `subtitle` is supplied; the description opens on hover, focus, click/tap, closes on Escape/outside click, and is exposed to assistive tech via `aria-expanded`/`aria-describedby` (`data-testid="page-header-info"` / `page-header-info-tooltip`).
- `meta` (counts, IDs, statuses) stays visible below the title; it is not hidden behind the info icon.
- Reusable `PageInfo` moved the `/docs/[slug]` article description behind the same **i** control.
- Dynamic metadata on `/testing/[id]` and `/external-sources/[id]` moved to visible `meta`; their explanatory copy is behind **i**.
- `/templates` count is visible as `meta`; its explanatory copy is behind **i**.
- Custom headers without `PageHeader` are noted per page below.

**Global suggestion:** keep every page header to `Title + ? Help + i Info + visible meta + primary action`; avoid repeating long descriptions in the body unless they are actionable instructions or legal/safety copy.

---

## A. Application pages

### 1. `/dashboard` — Dashboard
**Current:** command deck with KPI tiles, Strategy Bank preview, readiness summary and workflow cards; explanatory subtitle now behind **i**.
1. Reduce the six KPI tiles to four primary tiles (Strategies, Ready, Tests approved, Overall readiness) and move Drafts/Synced into the workflow cards or a “More stats” tooltip.
2. Add a role-aware primary action row near the title: `New Strategy` for admin/trader, `Review Testing` for analyst, `Open Approvals` for risk approver, nothing for viewer.
3. Make readiness blockers/capped-strategy counts clickable so users can jump directly to `/readiness` or `/testing`.
4. Show an explicit “last refreshed” timestamp and a compact API/data-health pill in the readiness card instead of relying on stale numbers.
5. Add a compact first-run checklist (pick authoring mode → save draft → test → readiness) that disappears after first strategy save.
6. Replace dense stage/status combinations in preview rows with one primary stage badge plus hover details.
7. Restore a compact recent-activity feed or change summary (who changed what) without bringing back trading widgets.
8. Add saved filter/search state for the Strategy Bank preview and a clear “View all” affordance.
9. Improve loading/error states per panel (skeletons + retry) so one failed API call does not make the whole dashboard feel broken.
10. Give empty-state copy role-specific next steps (e.g. analyst sees “Review existing strategies/tests” instead of only “Create strategy”).

### 2. `/strategies` — Strategy Bank
**Current:** full strategy inventory with filters, readiness/stage badges, exports, compare, delete and per-row actions; description behind **i**.
1. Add a sticky bulk-action bar when rows are selected (export, compare, queue sync, delete) with a clear selected count.
2. Add saved views/filters (My drafts, Ready for handoff, Blocked in testing, Needs sync) persisted per user.
3. Replace always-visible action icons with a role-aware overflow menu; disable actions the role cannot use with tooltips.
4. Show owner, version, updated-at and last-sync error in one consistent column set with explicit sort indicators.
5. Make readiness score chips clickable to show cap/blocker details on hover and offer “Open readiness row”.
6. Add inline error/fix hint when latest sync or last test failed (e.g. `Retry sync`, `Open test detail`).
7. Make delete confirmation explain impact (rule template mirror, version history, import link) and offer deactivate/archive when appropriate.
8. Add a “Duplicate strategy” action to speed up creating variants/new versions.
9. Ensure row selection, context menu and row activation are complete keyboard flows with visible focus.
10. Show an explicit empty-bank state with Build, AI Builder, Import and Docs links rather than a bare table.

### 3. `/builder` — Manual Strategy Builder
**Current:** 10-step wizard with sticky action bar, wizard rail, central form and wide-screen context panel; step descriptions live in the rail/help.
1. Move rare toolbar actions (`Import`, `Package`, `KB`) into a “More” overflow menu on narrow viewports so `Save draft` remains the primary action.
2. Add an explicit dirty/validation status pill (Draft saved / Unsaved changes / server error) with an `i` tooltip explaining the difference.
3. Show per-step validation badges (error/warning) in the wizard rail and let clicking an error jump to the field.
4. Hide step subtitles behind a small info tooltip (or only show current step subtitle) to reduce vertical/visual noise in the rail.
5. Add a sticky mobile footer with Back/Continue and step progress; keep the desktop sticky bar consistent.
6. Collapse the builder context panel by user preference; on 1440–1919px widths provide a toggle instead of hiding it completely.
7. Put long helper paragraphs in the steps behind info icons/tooltips with a “Learn more” help link.
8. Make Save draft / Finish & Save labels explain scope via tooltip (incomplete allowed vs all-10-step validation) and show unsaved warning before leaving.
9. Add inline “Revert step” or undo for accidental changes in complex steps (legs/rules/adjustments).
10. Improve keyboard/accessibility: focus first field on step change, announce step title/validation count with aria-live, and show shortcut help contextually.

### 4. `/ai-builder` — AI Strategy Builder
**Current:** 3-zone workbench (sessions, chat, preview/approval), attachment strip, validation and saved card; title description moved behind **i**.
1. Make the conversations rail collapsible and add search, rename, archive/delete and sort so long histories stay manageable.
2. Compact long top subtitle into the header info icon (now supported); keep status/interpreter badges prominent.
3. Split the preview pane into tabs (Summary, Requirement checklist, Validation, Explanation, History) to reduce long vertical scroll.
4. Pin approval/actions (`Approve & Create Strategy`, `Modify`, `Reject`) in a sticky footer inside the preview pane (with the warnings acknowledgement next to Approve).
5. Show pending questions as a progress checklist/anchors and scroll/highlight the corresponding answer input.
6. Make assumption-vs-config warnings visually linked to the exact missing entry condition and offer “Add entry rule” / “Modify strategy” actions.
7. Improve attachment UX: compact overflow `+N`, clear count/KB usage, preview on click, and explicit remove-confirmation copy.
8. Add copyable canonical-rule examples and inline error hints when validation codes fail (e.g. unsupported operator/field).
9. Make saved card actions (`Open in Manual Builder`, `Rule templates`, `My Strategies`) primary and move raw explanation into a collapsible section.
10. Add clearer streaming/loading status, timeout/retry handling and a persistent LLM vs local-parser explanation tooltip.

### 5. `/testing` — Test & Validate Master Control
**Current:** KPI tiles, strategy validation table, Approval Centre tabs/bulk actions, bugs/reports; description behind **i**.
1. Replace the long subtitle with a short meta line (e.g. “27 strategies · 0 approved · 27 blocked”) and keep guidance behind **i**.
2. Separate “Run tests” and “Approvals” into clear tabs/sections with approval-specific sticky action bar.
3. Make role permissions explicit near approval actions (who can Dev/QA/PAPER/LIVE approve) with disabled-reason tooltips.
4. Add quick filters/chips for Blocked, Failed tests, Pending approval, Stale daily check, Critical bugs.
5. Show daily-check failure counts and top corrective actions inline per row, expandable in a drawer.
6. Make KPI tiles clickable filters (e.g. click Blocked → filter table to blocked strategies).
7. Add bulk test selection with progress, cancel and per-row status feedback.
8. Link health score caps/overrides to an info popover explaining the exact blocker.
9. Improve empty/loading/error states and keep report/screenshot download controls accessible with labels.
10. Reduce table density for smaller screens via sticky first columns and a row-detail drawer.

### 6. `/testing/[id]` — Strategy Test Detail
**Current:** per-strategy test dashboard with kpis, approvals, 20-item morning checklist, bugs/reports; dynamic ID/family/version now in visible meta, description behind **i**.
1. Split the long page into tabs (Overview, Test Runs, Morning Check, Approvals, Bugs, Reports) with URL state.
2. Pin a compact action/approval bar below the title so `Test All`, `Morning Check`, `PDF` and approvals stay reachable while scrolling.
3. Show a clear “why health is capped/overridden” info popover beside the health score.
4. Make hash mismatch banner actionable with one-click `Run Test All` and explanation of hash v2 requirements.
5. Render the 20-item morning checklist in collapsible groups with pass/fail counts and search.
6. Highlight emergency-stop state prominently with a recovery/permission explanation.
7. Add run-to-run diff (latest vs previous) for tests, health, bugs and config hash.
8. Make reports/screenshots a dedicated list with capture status, version and download buttons.
9. Add an audit timeline link/drawer for approvals, edits and test runs.
10. Add responsive collapse for KPI grid and sticky column headers in long tables.

### 7. `/readiness` — Kuber Alpha Readiness
**Current:** summary cards, per-row handoff + Builder readiness breakdown, Check trades evidence, Route A operator/status panels; description behind **i**.
1. Add a sticky filter/search toolbar with saved views (Needs action, Blocked, Synced, Builder below 80).
2. Give each row a clear “Next action” column (Build/Test/Approve/Queue sync/Map owner) instead of requiring interpretation of blockers.
3. Show concise status chips (Handoff score, Builder score, sync state, cap) and move full breakdown into row detail drawer.
4. Collapse the Route A operator/status panels behind an admin/trader expandable section or dedicated tab so normal readiness is not overwhelmed.
5. Make blocker text copyable and clickable to jump to the exact page/step to fix.
6. Explain score caps with inline info tooltips; avoid long inline explanations inside rows.
7. Add bulk Queue/Retry sync with selected rows, progress toast and per-row result.
8. Show last sync/reconciliation timestamp and data freshness clearly.
9. Improve Check trades state UX: loading skeleton, error retry, last checked time and “no trades yet” guidance.
10. Add a role-aware legend/difference explanation for viewer/analyst read-only views.

### 8. `/strategies/[id]/docs` — Strategy Details Dossier
**Current:** read-only dossier with badges, description/notes, builder readiness card, Kavach status, risk policy, legs/rules/JSON; metadata currently inline.
1. Add a sticky “On this page” TOC (Summary, Readiness, Legs, Entry Rules, Risk, Kavach, JSON) for quick navigation.
2. Collapse large SummaryCards by default or split into tabs (Overview, Configuration, Risk/Kavach, Raw JSON).
3. Move raw strategy JSON behind a collapsed `details`/copy/download action instead of showing a large block by default.
4. Add copy buttons for strategy ID, config hash, version and canonical link value.
5. Put status/risk/family badges in one compact header row with consistent variants and tooltip meanings.
6. Add links to version history/diff and latest test run from the header.
7. Show Builder readiness cap/blockers in a concise summary with expandable evidence; hide long runtime detail by default.
8. Make header actions role-aware (Edit in Builder only for admin/trader, read-only copy for others).
9. Add print/export dossier action (PDF/JSON) next to Back to list.
10. Improve mobile wrapping for identifiers and long JSON strings.

### 9. `/rule-templates` — Risk Templates
**Current:** filter/metrics rail, template table, selected template context pane, history/edit/activate; description behind **i**.
1. Rename title/label to “Risk Templates” everywhere and make the distinction from legacy Templates obvious in the header info.
2. Collapse the left filter/metrics rail on <1280px and allow it to toggle, keeping the table full width.
3. Add status/mode/source filter chips with “Clear all” and result counts.
4. Use consistent risk-limit summary chips with tooltips for missing vs zero values.
5. Add a status legend (DRAFT / APPROVED / ACTIVE / archived) near the table header.
6. Show which external source(s) and base strategy use the selected template with links.
7. Move configuration history into a drawer with version diff and copy-config action.
8. Add confirmation/blocked explanation for edit/activate/archive actions per role.
9. Replace verbose descriptions in cards with concise labels and an **i** tooltip.
10. Add an empty-state CTA to register a source or open the docs on templates/risk configuration.

### 10. `/external-sources` — External Sources
**Current:** source list with connection status, credential state, catalog count, Route A status, register/test/sync/toggle dialogs; description behind **i**.
1. Move long explanatory subtitle behind **i** (done) and add a visible “Configuration only — Kuber Alpha handles execution” banner near the title.
2. Add provider-profile badges and status legend (READY / CONFIG_ONLY / BLOCKED_OWNER / TEST_ONLY) with tooltips.
3. Group or filter sources by status/provider; add search and saved filters.
4. Show last error summary inline per row with `View log`/`Edit` CTA.
5. Turn Register Source into a stepped dialog (connection → credentials → endpoints → test → save) with inline validation.
6. Show credential rotation age/expiry warning chips and a one-click “Rotate secret” action for admins/traders.
7. Make Test connection / Sync actions show progress and last test/sync timestamps.
8. Add Route A status summary per row with a deep link to binding detail.
9. Hide/disable mutation actions for read-only roles with a visible read-only notice.
10. Add a strong empty state with docs/sample configuration and a clear `Register source` CTA.

### 11. `/external-sources/[id]` — External Source Detail
**Current:** source header with provider/URL moved to visible meta, status/credential/sync metadata, Catalog/Mappings/Signals tabs and Route A binding card; description behind **i**.
1. Add sticky tabs + counts (Catalog, Mappings, Signals, Route A) and preserve selected tab in the URL.
2. Keep provider/URL metadata in the visible meta row (done) and make the header info tooltip short and action-oriented.
3. Collapse/view-toggle the “Route A binding & connector matrix” card for non-admin users.
4. Add copyable sourceId/owner/Route A identifiers and direct link to docs.
5. Surface held signals with reason codes and quick “fix mapping / replay” CTAs.
6. Show per-mapping status chips and allow bulk deactivate/re-enable.
7. Show credential sealed/rotation status with last rotated and next expiry guidance.
8. Add explicit empty states for empty catalog/mappings/signals with clear next actions.
9. Add sticky test/sync progress and last run result summary.
10. Protect delete/rotate/disable actions with confirmation and role-specific explanatory tooltips.

### 12. `/templates` — Legacy Templates
**Current:** read-only legacy adjustment catalogue with filters/search; count moved to visible meta, explanation behind **i**.
1. Use title “Legacy Templates” consistently (sidebar/nav/help) so it is not confused with Risk Templates.
2. Add a prominent banner linking to `Risk Templates` and `Adjustments`.
3. Add filter chips for type/search with a clear state and result count.
4. Make read-only status explicit with a badge and info tooltip next to the title.
5. Standardize card heights and show only real fields (action/priority/enabled) with clear labels.
6. Replace the type dropdown with tabs if strategy/adjustment split is a primary use case.
7. Add an empty state with clear explanation and Link to Rule Templates.
8. Add virtualisation/pagination if legacy catalogue grows.
9. Add tooltips explaining why legacy templates cannot be edited here.
10. Keep typography/contrast consistent with the rest of the Risk Templates page.

### 13. `/library` — Strategy Library
**Current:** read-only READY/ACTIVE catalogue with tabs Strategies/Components/Rules and card grid; description behind **i**.
1. Move counts into visible meta chips and keep description behind **i** (already done).
2. Persist selected tab in URL and make tab bar sticky.
3. Add search + filters by family/market/status/risk profile.
4. Make each Strategy card clearly clickable with an explicit “Open dossier” affordance.
5. Add badge legend (READY/ACTIVE) and link to Strategy Bank.
6. Add meaningful empty states for Components/Rules tabs with explanation and docs link.
7. Add loading skeletons and retry on API failure.
8. Add “Compare selected” action for 2+ library strategies.
9. Add sort by updated/name/family and keep card grid responsive.
10. Show role restrictions read-only note and avoid any mutation controls.

### 14. `/compare` — Compare Strategies
**Current:** advisory side-by-side comparison; no subtitle currently.
1. Add an explicit description behind **i** explaining comparison is advisory only.
2. Support URL-persisted strategy selection (`?ids=`) and shareable comparison links.
3. Add “differences only” toggle and highlight changed fields.
4. Provide a clear empty state when fewer than two strategies are selected with link to Strategy Bank.
5. Group comparison rows by family, structure, entry/exit, risk, readiness.
6. Add sticky strategy headers while scrolling long comparisons.
7. Add export CSV/PDF for comparison.
8. Add links from each column header to dossier/testing/readiness.
9. Make mobile comparison horizontally scrollable with sticky first column.
10. Add loading/error handling and clear no-data placeholders.

### 15. `/compiler/sessions` — Compiler Sessions
**Current:** list of compiler sessions with New Session; description behind **i**.
1. Add search/sort/filter for sessions and pagination.
2. Show status badge, owner, last activity and message count per row.
3. Add duplicate/archive/delete actions with confirmation.
4. Make `New Session` the main primary CTA and add example starting prompts.
5. Move the “design aid only, not approval/execution” note into visible callout or title info tooltip.
6. Add role-based read-only state for viewers/analysts.
7. Add loading/error/empty states with Retry and link to Builder.
8. Improve row keyboard/click accessibility.
9. Show last generated strategy/package link if available.
10. Keep title/header English consistent with page help article.

### 16. `/compiler/sessions/[id]` — Compiler Session Workspace
**Current:** ConversationWorkspace with small guide link; no PageHeader.
1. Add consistent page header with session title, status badge, Help (?) and Info (i) containing session guidance.
2. Separate conversation, generated architecture, requirements and outputs into tabs/panels.
3. Add sticky action bar for `Load into Builder`, Save, Export/Copy.
4. Show structured editable preview of generated legs/rules/risk with validation warnings.
5. Add copy code/JSON buttons and inline error hints.
6. Allow renaming the session and searching conversation messages.
7. Improve composer accessibility (Enter to send, Shift+Enter newline hint, labelled send button).
8. Add clear “design aid only” safety callout near generated output.
9. Make the workspace responsive for ≤1280px screens.
10. Add loading/error states for missing session IDs with link back.

### 17. `/backtest` — Backtesting (Synthetic)
**Current:** synthetic backtest with cost controls, KPI cards, equity curve, trade log; description behind **i**.
1. Highlight `SYNTHETIC` badge next to title and keep description behind **i**.
2. Group inputs into collapsible sections (Strategy, Dates, Costs) with sensible defaults.
3. Add cost presets (zero, conservative retail) and inline validation errors.
4. Make results KPI cards include total fees/slippage and show net vs gross clearly.
5. Add empty state before first run explaining synthetic paths and methodology.
6. Add chart legends/tooltips and show drawdown shading.
7. Add export results (CSV/JSON/PDF) actions.
8. Show `appliedRules.unsupportedConfiguredRules` prominently as warnings.
9. Add date-range helper (last 30/90/180 days) with market holiday awareness.
10. Make trade log sortable/filterable/paginated and responsive.

### 18. `/import` — Import Package
**Current:** file upload/import result; explanatory subtitle now behind **i**.
1. Replace file input with a clear drag-and-drop zone and accepted-file guidance.
2. Show a 3-step indicator (Choose ZIP → Validate → Review/Save).
3. Display validation errors mapped to package files/fields with actionable fixes.
4. Add a visible “Import loads into Builder as unsaved draft” note.
5. Link to export/package docs and a sample package.
6. Show progress for large files and disable double import.
7. Show imported strategy summary/version before confirmation.
8. Make file input keyboard accessible with visible focus/label.
9. Add success CTA “Open in Builder” and “View in Strategy Bank”.
10. Add error state for corrupt/unsupported ZIP with Retry.

### 19. `/knowledge` — Knowledge Base
**Current:** sidebar tree + document viewer/dashboard, create/seed actions; custom header top bar.
1. Add a compact title row with `Knowledge Base`, Help (?) and Info (i) rather than plain text breadcrumb.
2. Make sidebar collapsible and remember preference; add keyboard shortcut to focus search.
3. Add search highlighting, category counts and clear no-results state.
4. Add copy buttons on code/commands and improve document typography/readability.
5. Add edit/delete confirmation and role-gated controls with disabled reasons.
6. Validate New Entry form inline (required fields, tags, category).
7. Show clear backend/local-seed source badges and offline notice.
8. Add related entries/backlinks and prev/next navigation.
9. Add skeleton/loading and error retry states.
10. Add export/print entry and link to in-app docs.

### 20. `/docs` — Documentation Hub
**Current:** searchable docs categories/cards; description behind **i**.
1. Add a prominent hero search input with keyboard shortcut hint.
2. Add “Start here” onboarding card and most-viewed guides.
3. Show article metadata (read time/updated) and category counts.
4. Add saved/bookmarked articles (local per user).
5. Add clear no-results state with reset filters.
6. Provide consistent links to in-app Help and PDF guide.
7. Improve mobile category navigation (horizontal chips or drawer).
8. Keep card heights aligned and avoid duplicate doc titles.
9. Add role-specific quick links (Builder overview for traders, Readiness for analysts).
10. Add link to FAQ/troubleshooting for common blockers.

### 21. `/docs/[slug]` — Documentation Article
**Current:** 3-column reading layout with category nav, article, On-this-page and metadata; description moved behind **i** via `PageInfo`.
1. Add sticky On-this-page active-section scrollspy highlighting.
2. Add reading progress bar and print/PDF action.
3. Add previous/next article navigation at the bottom.
4. Add copy buttons for code blocks and language labels.
5. Make long tables horizontally scrollable and wrap code safely.
6. Add in-article search/highlight or jump-to-section from sidebar.
7. Add “Was this helpful?” feedback and link to Help panel.
8. Add breadcrumb linking back to `/docs` and category.
9. Improve mobile TOC collapse and touch targets.
10. Add related docs/help articles from page context.

### 22. `/connectivity` — Engine Connectivity
**Current:** tabs Overview/DXCC/API & Connectivity with keys, screeners, connections, alerts, audit, docs; no subtitle currently.
1. Add Info (i) description explaining read-only/admin-only boundary and Stage 2 ownership.
2. Put active tab in URL and make tab bar sticky with counts/badges.
3. API Keys: one-time secret reveal with copy/confirm-saved flow and clearer masked format.
4. Screeners: add search/filter/pagination and clearer provenance status.
5. Connections: show health/latency/last heartbeat cards with last error code.
6. DXCC: emphasize read-only status, last refreshed time and stale warning.
7. Alerts: add ack/resolve confirmation, filter by open/resolved, show repeat policy.
8. Docs downloads: show MD/PDF actions with loading/disabled reasons.
9. Reduce dense technical paragraphs; move explanations into info tooltips.
10. Add role-aware view (admin mutations, analyst read-only) and error/retry states.

### 23. `/versions` — Version History
**Current:** version list/compare/audit/rollback; description behind **i**.
1. Put strategy selector and selected strategy meta next to the title.
2. Add search/filter by version/author/date and pagination.
3. Show versions as a timeline with clear current vs historical badges.
4. Add field-level diff with changed/unchanged highlighting.
5. Make rollback confirmation explain effect on status/approvals/sync.
6. Add download snapshot JSON/export action.
7. Link selected version to dossier/testing/readiness.
8. Fix/ensure tab state is reflected in URL.
9. Add clear empty/error/loading states.
10. Add sticky compare/rollback toolbar on wide screens.

### 24. `/adjustments` — Adjustments
**Current:** adjustment templates list/create/edit/delete; description behind **i**.
1. Use title “Adjustments” consistently (sidebar/help/page).
2. Add visible callout linking strategy-level adjustments in Builder Step 6 and Kavach plan Step 7.
3. Move create/edit form into a right-side drawer or modal to keep list scannable.
4. Add search/filter by action/type/enabled/priority.
5. Show read-only badge and hide/disable mutations for viewer/analyst.
6. Standardize template rows with action/priority/target/enabled chips.
7. Add delete confirmation and dependency warning.
8. Add inline validation for JSON action parameters.
9. Add empty state with example template/CTA.
10. Make list responsive and keep add button sticky/first.

### 25. `/settings` — Settings
**Current:** sticky section rail, appearance/validation/admin/integration cards; no subtitle currently.
1. Add a short Info (i) description to the title instead of inline helper paragraphs.
2. Group personal vs admin settings with clear headers and badges.
3. Add dirty/saved state per card and toast confirmation.
4. Move long setting explanations into tooltips/info icons.
5. Show secret fields as write-only with last updated/rotated timestamp.
6. Make integration handshake result compact and copyable on failure.
7. Add inline validation for URLs/keys/env fields.
8. Add per-setting reset-to-default action.
9. Explain hidden admin settings for non-admin users in a visible note.
10. Add search across settings sections (especially on 1920px).

### 26. `/admin` — Administration Overview
**Current:** admin cards for Users/Roles/Connectivity, system metrics and terminal-style panel; description behind **i**.
1. Keep metrics compact and make each metric card link to its relevant monitoring/connectivity view.
2. Make entire cards clickable with clear hover/focus states.
3. Replace terminal-style lines with structured status table/cards and last-updated time.
4. Add Refresh action and loading/error states per metric group.
5. Hide terminal decoration when healthy; emphasize warnings only.
6. Show user/role counts as links to `/admin/users` and `/admin/roles`.
7. Add quick links to audit log/security checklist for admins.
8. Ensure cards remain responsive at 768px and 1920px.
9. Add role/access denial explanation for non-admin direct visits with link back.
10. Avoid stale/presented-as-live values; label data sources clearly.

### 27. `/admin/users` — User Management
**Current:** master-detail user table and detail pane, create user form; no subtitle currently.
1. Add Info (i) description for account lifecycle/security guidance.
2. Add sticky search/filter bar by role/status/desk and count meta.
3. Improve create-user dialog validation (password requirements, duplicate email/username).
4. Add explicit Unlock action with last failed attempt/lock expiry visible.
5. Show last login, token version, desk/role and created date in detail.
6. Disable delete when in use; explain deactivate alternative.
7. Use consistent role pill colors and role labels across app.
8. Add confirmation and audit note for sensitive actions (role change, reset, delete).
9. Improve responsive detail pane (drawer below 1280px).
10. Add empty/error/loading states and keyboard row selection.

### 28. `/admin/roles` — Role Management
**Current:** role list/cards and permission editor; no subtitle currently.
1. Add Info (i) description for permission model and system roles.
2. Clearly mark system roles as protected from delete/edit as applicable.
3. Group permission flags by module with select all/none per group.
4. Add search/filter permissions and a sticky Save/Reset bar.
5. Warn before risky permission changes with a diff summary.
6. Show assigned user count per role and delete guard.
7. Add last modified/audit info.
8. Improve role card grid/detail pane responsiveness.
9. Make permission tooltips explain what each permission unlocks.
10. Add unsaved-change indicator and cancel/reset action.

### 29. `/login` — Sign In
**Current:** centered login card with role selector, login ID, password, help trigger and optional role hint.
1. Replace inline “Sign in to your account / Sign-in help” clutter with a concise title + Help (?) and Info (i) controls.
2. Add password visibility toggle and caps-lock warning.
3. Improve role selector text to explain support accounts can be typed manually.
4. Show distinct inline errors for invalid credentials, locked account (with unlock guidance) and 429 rate limit (with retry countdown).
5. Add return-path context if redirected from a protected page.
6. Add loading/success transition state and disable double submit.
7. Keep brand/logo prominent; consider using the title artwork asset when available.
8. Ensure form labels/autofocus/error aria-live and keyboard flow are accessible.
9. Add concise help line for locked/forgotten account (contact admin) without dead-end links.
10. Keep local environment/password guidance clear and avoid exposing credential hints in production UI.

### 30. `/about` — About
**Current:** public page with hero title and long description, sections and cards.
1. Reduce hero paragraph length; move secondary detail behind Info (i) or “Read more”.
2. Add sticky section navigation/TOC on wide screens.
3. Improve visual hierarchy with consistent card spacing and icon alignment.
4. Add role-aware CTA (Sign in / Open app) and link to Docs/Guidelines.
5. Break long paragraphs into bullets/cards with skim-friendly headers.
6. Add architecture/ecosystem diagram image or SVG illustration.
7. Ensure text contrast meets AA in both light/dark scopes.
8. Add last-updated/version metadata and links to FAQ/Troubleshooting.
9. Make sections responsive and avoid huge empty gaps.
10. Add footer/legal/security boundary note consistent with marketing site.

### 31. `/guidelines` — Strategy Creation Guidelines
**Current:** public guidelines page with hero title and multi-section content.
1. Add sticky TOC or section index for long guideline content.
2. Shorten hero description; keep details behind Info (i) or collapsible sections.
3. Use consistent section cards with anchors/copy links.
4. Add interactive checklist/download PDF for authoring guidelines.
5. Add family/strategy filter to jump to relevant guidance.
6. Link each guideline to the matching Builder step/help topic.
7. Improve typography/line length for readability on 1920px.
8. Add “last updated” and owner metadata.
9. Ensure mobile navigation/accordion works cleanly.
10. Add CTA to open Builder or AI Builder when ready.

### 32. `/` — Root entry
**Current:** server redirect to `/strategy-factory`.
1. Keep redirect fast; consider preserving query/hash if marketing links rely on them.
2. Document the redirect in page help/index so support knows `/` never shows app dashboard.
3. Ensure marketing CTA “Open app” points to `/dashboard` when authenticated rather than relying on redirects.
4. Add lightweight error fallback if `/strategy-factory` fails to load.
5. Keep metadata/OG tags on the destination page.
6. Consider role-aware redirect for authenticated users (`/dashboard`) vs anonymous (`/strategy-factory`) if product wants.
7. Avoid redirect loops when auth middleware is enabled.
8. Monitor 301 vs 307 semantics for SEO/caching.
9. Add smoke test coverage for `/` → `/strategy-factory`.
10. Keep route documented in the page/screen map.

---

## B. Public / marketing pages (`/strategy-factory/**`)

### 33. `/strategy-factory` — Marketing Home
**Current:** hero with large title/description, workflow box, KPIs, feature cards, sections and footer.
1. Shorten hero paragraph and put secondary detail behind Info (i)/“Learn more”.
2. Use a subtle title accent artwork/background (generated image) behind the hero title to increase visual appeal without hurting readability.
3. Add primary CTA “Sign in” + secondary “Build Strategy” with role-aware session behavior.
4. Replace floating workflow box with a responsive horizontal stepper on mobile.
5. Add trust/boundary banner (“Kuber Alpha owns execution; Gate 4 not signed”) near CTAs.
6. Add section navigation/TOC sticky rail (already MarketingToc) with improved contrast.
7. Make feature cards more scannable: shorter copy, icons, consistent height.
8. Ensure all links use Next Link where appropriate and avoid plain `<a>` reloads.
9. Add FAQ/search or quick links to docs/troubleshooting.
10. Optimize heavy motion/particles for reduced-motion and low-end devices.

### 34. `/strategy-factory/api` — API Documentation
**Current:** heading, SDK cards and API sections; long intro paragraph.
1. Move the long intro paragraph behind Info (i) or condense to 1–2 lines.
2. Add sticky sidebar TOC for API sections/endpoints.
3. Add endpoint method/path chips and copy buttons.
4. Add search/filter across endpoints.
5. Make SDK cards link to real docs/repos and show version.
6. Improve code block styling, horizontal scroll and copy action.
7. Add “authentication/service HMAC” callout near top.
8. Add role/scope and rate-limit badges per endpoint.
9. Make layout responsive with readable max-width/line length.
10. Add link to interactive Swagger when enabled/available and offline guidance.

### 35. `/strategy-factory/architecture` — Architecture Explorer
**Current:** heading, intro paragraph, layer cards and disaster recovery sections.
1. Move long intro paragraph behind Info (i) or shorten.
2. Add interactive layer tabs/accordion to avoid long stacked cards.
3. Add architecture diagram/image with zoom/legend.
4. Link each layer/component to its docs or engine registry entry.
5. Add search within architecture.
6. Show data flow arrows/ownership boundaries (SF vs Kuber Alpha vs Vega).
7. Improve spacing/typography and mobile stacking.
8. Add “last updated” and owner/source reference.
9. Add glossary tooltips for engine names (Lakshmi, DXCC, Kavach, etc.).
10. Add export/print architecture overview.

### 36. `/strategy-factory/certification` — Strategy Certification
**Current:** multi-phase certification stepper with checklists, approvals, gates and certificate.
1. Add sticky progress header with phase count, current phase and completion percentage.
2. Move phase long descriptions behind info icons; keep only action guidance visible.
3. Make phase nav collapsible/horizontal scroll with keyboard support.
4. Persist progress and allow resume from last phase.
5. Add clear separation between internal certification and external Kuber Alpha/Gate 4 signoff.
6. Show disabled/blocked reasons inline with tooltips.
7. Add evidence/config summary panel beside approvals.
8. Improve mobile layout of phase steps and checklist.
9. Add export certificate/evidence JSON/PDF.
10. Keep Gate 4/NO-GO status visually unmistakable and never imply live authorisation.

### 37. `/strategy-factory/certification/reports` — Certification Reports
**Current:** saved reports list with hydration/loading/empty states.
1. Add Info (i) description and count meta.
2. Add search/filter/sort by strategy/status/date.
3. Make report cards/tables show strategy, version, timestamp and outcome badges.
4. Add direct Open + Download PDF/JSON actions.
5. Show loading skeletons and retry on load error.
6. Explain empty state with link to run certification.
7. Make report rows keyboard accessible and mobile responsive.
8. Show latest vs historical report indicators.
9. Add bulk export selected reports if useful.
10. Keep report naming/versioning clear and avoid truncation.

### 38. `/strategy-factory/certification/reports/[name]` — Report Detail
**Current:** report loading/not-found states and rendered report details.
1. Add consistent page header/breadcrumb back to reports.
2. Add Info (i) for report methodology/disclaimer.
3. Make report metadata (strategy, version, generated date) visible at top.
4. Add print/download actions and raw evidence link.
5. Clearly highlight failed gates/blockers and PASS evidence.
6. Make long evidence tables scrollable and readable.
7. Add status/gate badges with consistent variants.
8. Handle missing/corrupt report with helpful recovery link.
9. Add role-restricted audit note.
10. Improve mobile layout and avoid clipped long identifiers.

### 39. `/strategy-factory/docs` — Product Documentation
**Current:** documentation page with search/category sections and cards.
1. Add a prominent top search box with placeholder examples.
2. Move long hero description behind Info (i) or shorten.
3. Add sticky category nav/TOC and active-state highlight.
4. Show reading time/updated metadata per card.
5. Add quick links to in-app docs and detailed help PDF.
6. Improve empty/no-results state and search highlighting.
7. Add beginner “Start here” path.
8. Make documentation cards responsive and consistent height.
9. Add code/copy support for command snippets.
10. Add link to FAQ/troubleshooting at end of page.

### 40. `/strategy-factory/execution` — Strategy Handover to Kuber Alpha
**Current:** handover guidance page with sections.
1. Add explicit boundary banner: Strategy Factory prepares; Kuber Alpha owns activation/execution.
2. Shorten hero copy; put detail behind Info (i).
3. Add step-by-step handover checklist with status/links.
4. Add downloadable handover template/checklist.
5. Clarify Gate 4 NOT SIGNED and no live orders from SF.
6. Add links to readiness/route A/runbooks.
7. Improve section hierarchy with TOC.
8. Show architecture/flow diagram for handover boundary.
9. Add last-updated/version metadata.
10. Ensure responsive cards and consistent typography.

### 41. `/strategy-factory/faq` — Frequently Asked Questions
**Current:** searchable FAQ list with categories, loading/error states.
1. Shorten intro paragraph; keep details in Info (i).
2. Add sticky category filter chips and collapse/expand all.
3. Add direct deep links to each question and copy-link buttons.
4. Add no-results state with contact/support CTA.
5. Group questions by role/task (Builder, AI, Readiness, Troubleshooting).
6. Add “Was this helpful?” feedback per FAQ.
7. Add loading skeleton and retry on load failure.
8. Highlight codes/commands with copyable code chips.
9. Add related docs/troubleshooting links inside answers.
10. Improve mobile accordion touch targets and spacing.

### 42. `/strategy-factory/guidelines` — Strategy Creation Guidelines
**Current:** guidelines sections with cards and rules; checklists.
1. Add sticky section navigation and back-to-top action.
2. Shorten section intros; move prose detail into collapsible content or info tooltips.
3. Add progress/checklist mode for applying guidelines to a strategy.
4. Link each rule to Builder step/help/article.
5. Add family-specific filter (straddle/spread/condor etc.).
6. Add copy/export checklist.
7. Improve contrast and typography on marketing scope.
8. Add “last updated” and example strategies links.
9. Make cards responsive with consistent spacing.
10. Add CTA to open Builder with guideline context.

### 43. `/strategy-factory/testing` — Testing & Validation Hub
**Current:** testing hub with phases/cards and validation gateway content.
1. Reduce dense intro copy; use Info (i) and short badges.
2. Make testing phases a clear vertical/horizontal stepper with status.
3. Separate SF-side testing from external Kuber Alpha paper/live validation.
4. Add links to live `/testing` app and docs.
5. Add cards for SVL/UAT/Backtest/Paper guidance with icons and counts.
6. Show Gate 4 / NOT SIGNED boundary visibly near CTAs.
7. Improve card grid consistency and mobile stacking.
8. Add loading/error state handling for embedded data.
9. Replace emoji/icons with consistent line icons.
10. Add copyable test-plan export or checklist.

### 44. `/strategy-factory/testing/backtest` — Historical Backtesting (Marketing)
**Current:** benchmark cards with targets/descriptions; content is informational.
1. Clarify relationship to in-app synthetic backtest (historical validation vs synthetic demo).
2. Shorten top description; move details behind Info (i).
3. Add a clear table of metrics/targets with pass/definition tooltips.
4. Add link to open `/backtest` app and docs.
5. Add “historical data provider not connected locally” status if applicable.
6. Improve visual hierarchy with consistent card sizes.
7. Add examples/disclosure of methodology and limitations.
8. Make metrics responsive and scannable on mobile.
9. Add copy/export benchmark table.
10. Ensure real values are sourced; no hardcoded fake live results.

### 45. `/strategy-factory/testing/paper-trading` — Validation & Testing Guidance
**Current:** guidance page for validation/testing boundary (Kuber Alpha owns paper/live).
1. Use clear page title and concise Info (i) description.
2. Add callout that Strategy Factory does not run paper/live trading.
3. Link to Kuber Alpha operations/runbook and Gate 4 status.
4. Add numbered workflow from build → test → approvals → handoff.
5. Reduce long paragraphs into cards/checklists.
6. Show role responsibilities (operator vs risk approver/admin).
7. Add FAQ/troubleshooting links for common approval blockers.
8. Improve responsive layout and typography.
9. Add last-updated metadata and evidence references.
10. Avoid implying paper/live validation is available in SF UI.

### 46. `/strategy-factory/testing/svl` — Strategy Validation Lab (SVL)
**Current:** SVL test modules/test-case viewer with loading/error states and expandable details.
1. Add sticky summary header (module count, test count, scoring).
2. Add search/filter by module/status and expand/collapse all.
3. Show pass/fail summary per module and overall score at top.
4. Make long test-case descriptions collapsed by default with clear expand button.
5. Add deep links per test case and copy ID.
6. Improve loading/error states with retry.
7. Use consistent code styling for inputs/expected values.
8. Make table/list responsive on mobile.
9. Add export/print SVL checklist.
10. Clarify SVL is reference/test catalogue, not live strategy execution.

### 47. `/strategy-factory/testing/uat` — Scenario Testing (UAT)
**Current:** scenario testing page with headings and content.
1. Add Info (i) description and concise title area.
2. Add category filter/search for scenarios.
3. Show scenario count/pass criteria prominently.
4. Link scenarios to actual in-app testing evidence/report where available.
5. Use consistent cards/tables with status badges.
6. Add copy/export checklist.
7. Add empty/loading/error states if data-driven.
8. Clarify manual/automated distinction.
9. Improve mobile responsive layout and scroll.
10. Add boundary note that UAT is not live authorisation.

### 48. `/strategy-factory/troubleshooting` — Troubleshooting Guides
**Current:** troubleshooting search/list with loading/error states.
1. Add prominent search box with example queries and clear filters.
2. Group troubleshooting by symptom/area (Login, Builder, AI, Testing, Readiness, Integrations).
3. Add deep links to each guide and copy-link action.
4. Show error codes/symptoms as searchable chips.
5. Add no-results state with support contact and docs link.
6. Include “still blocked? collect this evidence” checklist in guides.
7. Add loading skeleton and retry on failure.
8. Add related FAQ/docs links per guide.
9. Improve mobile accordion/readability.
10. Keep solutions truthful (no “enable flags”/live claims).

---

## C. Redirect / legacy-only routes

### 49–52. `/compiler`, `/journal-templates`, `/library/strategies`, `/library/components`, `/library/rules`
**Current:** server redirects (`/compiler` → `/compiler/sessions`, `/journal-templates` → `/settings`, `/library/*` → `/library`).
1. Keep redirects permanent/consistent and ensure redirected target works even with auth/middleware.
2. Preserve useful query/hash parameters where applicable.
3. Update all internal links/sidebar/docs to canonical targets rather than redirect paths.
4. Add smoke tests for each redirect chain (single hop, no loop).
5. Give users a brief notice/context if a bookmarked legacy route redirects.
6. Remove legacy items from help/screen maps or label as redirects.
7. Ensure `/journal-templates` guidance points to Builder Step 9 / Settings.
8. Keep `/library/*` bookmark compatibility while documenting `/library`.
9. Avoid duplicate sidebar entries/links to redirects (already hidden from nav).
10. Periodically review whether redirect routes can be retired after analytics/log review.

---

## D. Cross-page priority rollout

1. **Do now (app-wide):** keep `PageHeader` descriptions behind the **i** control; retain only `meta` visible; apply `PageInfo` to custom article/detail headers (done for docs article).
2. **Next:** apply the same info-tooltip pattern to lengthy in-page helper paragraphs (Builder steps, Settings, Readiness blockers, AI warnings).
3. **Next:** add consistent role-aware actions/disabled reasons across pages; remove any duplicate controls.
4. **Next:** add missing empty/loading/error states and sticky action bars on long workbenches.
5. **Title artwork:** no DeepSeek image-generation model exists in the available model list (DeepSeek returned 0 image models); the available image provider attempt failed due insufficient image credits. Use current CSS/brand tokens for title polish until an image model/credit is configured, then add a subtle brand-appropriate header accent image rather than heavy per-page artwork.
