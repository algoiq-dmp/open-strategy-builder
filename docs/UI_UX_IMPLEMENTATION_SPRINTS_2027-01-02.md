# UI/UX Page Audit — Sprint Implementation Plan

**Date:** 02 January 2027
**Source:** `docs/UI_UX_PAGE_AUDIT_2027-01-02.md` (10 suggestions per page, 52 route entries).
**Constraint:** no live activation, no orders, Gate 4 remains **NOT SIGNED**. Existing dirty files from concurrent work (e.g. `ai-builder/*`, `globals.css`, backend files) are not staged or overwritten.

## Sprint map

| Sprint | Theme | Pages / surfaces | Status |
|---|---|---|---|
| **Sprint 1** | Shared foundations + core workflow pages | `usePersistentState`; Dashboard; Strategy Bank; Builder; Testing (Master Control); Readiness; Settings | ✅ Committed `eb5f1a3`, deployed, live verified |
| **Sprint 2** | Detail, data & access workspaces | Compare; Import; Legacy Templates; Strategy dossier; Testing detail; Login | ✅ Delivered in this pass (commit follows) |
| **Sprint 2 (remaining)** | Other detail/admin/config pages | Rule Templates; External Sources list/detail; Versions; Adjustments; Library; Compiler sessions list/detail; Backtest; Knowledge; Docs hub/article; Connectivity; Admin overview / Users / Roles | ✅ Delivered (this pass; commit follows) |
| **Sprint 3** | Public marketing surfaces, legacy redirects & content polish | `/strategy-factory/**` pages, `/about`, `/guidelines`, redirect routes, smoke tests & docs | Planned |

## Sprint 1 implemented items

### Shared
- `frontend/src/hooks/use-persistent-state.ts`: SSR-safe localStorage-backed state for saved views/toggles.
- Page descriptions already moved behind the accessible **i** info control (`PageHeader` / `PageInfo`); **meta** stays visible.

### Dashboard (`/dashboard`)
- KPI strip reduced to **4 primary tiles** (Strategies, Ready, Tests approved, Overall readiness) with drafts/sync moved to their workflow cards.
- Role-aware primary action: admin/trader → New Strategy; analyst → Review Testing; risk_approver → Open Approvals; viewer → no author CTA.
- Clickable readiness stats (Synced/Queued/Action → `/readiness`; Tests approved → `/testing`).
- Last-refreshed timestamp + API health pill in the readiness panel.
- First-run checklist card when the bank is empty (pick mode → configure & save → test → readiness).
- Empty-state copy is role-aware (read-only roles see review links instead of authoring CTA).

### Strategy Bank (`/strategies`)
- Saved view chips (All / Ready / Draft / Active / Needs review) persisted in localStorage, plus search across name/family/owner/market.
- Row selection with sticky bulk action bar: export selected CSV, compare selected, queue sync selected (trader/admin), clear.
- Per-row **Duplicate** action (copy as new DRAFT in Strategy Builder) for traders/admins.
- Richer delete confirmation text, result count, select-all, empty-bank links (Builder, AI Builder, Import, Docs).

### Builder (`/builder`)
- Save status pill (`Saving` / `Save failed` / `Saved` / `Unsaved` / `Local draft`) with info popover explaining Save draft vs Finish & Save.
- All-steps validation summary chip (valid vs issue count).
- Wizard rail shows only the active step's subtitle; other steps keep the description as a tooltip, and per-step validation issue counts/badges.
- Compact "More" menu on narrow screens for Import / Package / KB while Save draft stays primary.
- Step navigation announces `Step X of 10 · title` with `aria-live`.

### Testing Master Control (`/testing`)
- KPI tiles are clickable quick filters (failed, blocked, testing, approved, live approved, open bugs) with `aria-pressed` state.
- Quick filter chips with counts + clear action; search combined with filter.
- Section jump links (Approval Centre, Strategy table, Bug monitor, Reports).
- Disabled-reason tooltips on role-restricted actions; loading row; sticky first column.
- Health override tooltip explaining the critical safety cap.

### Readiness (`/kuber-alpha-readiness`)
- Saved view chips (All, Needs action, Builder < 80, Blocked, Test approved, Synced) persisted per browser + counts.
- New **Next action** column with direct links/next step per strategy.
- Bulk sync selection + action bar (queue/retry selected) for traders/admins.
- Readiness breakdown/caps available via an info control next to the score.
- Route A operator/status panels collapsed behind a toggle to reduce page load noise; freshness timestamp; read-only role note.

### Settings (`/settings`)
- Title info description; grouped rail (Personal / Integrations / Administration).
- Settings search filters the rail and hides non-matching cards.
- Validation defaults: dirty indicator, disabled Save when clean, Reset to defaults action; saved state tracked.
- Long helper copy moved into info tooltips/collapsible details where possible.

## Sprint 2 implemented items (this pass)

### Compare (`/compare`)
- Shareable selection via `?ids=a,b,c` (restores on load, updates URL without history entries); restores full strategy details.
- **Differences only** toggle hides identical rows and reports hidden counts; differing rows highlighted.
- Export comparison CSV; sticky property/header cells; responsive horizontal-scroll table (`min-w-[720px]`).
- Column headers link to Strategy dossier, Testing and Readiness; richer advisory empty-state with Strategy Bank / Builder / Docs links.
- Title description moved behind info control; error state retry retained.

### Import (`/import`)
- 3-step indicator (Choose ZIP → Validate → Review), keyboard-accessible drop zone + visible `Browse ZIP` button.
- Explicit note that import stays in-browser until Save draft; error card with guidance and **Try another ZIP**.
- Package preview counts/warnings; primary **Open in Builder (unsaved draft)** loads the package into the Builder store (nothing saved until Save draft), plus Strategy Bank link, JSON download and Import another.

### Legacy Templates (`/templates`)
- Title **Legacy Templates** with Read-only badge and info description.
- Read-only banner linking to Risk Templates and Adjustments; type filter chips with counts + clear filters + shown count.
- Equal-height cards with real fields only; richer empty state with hint; test contract (Manage Rule Templates / Open Rule Templates / no click affordance) preserved.

### Strategy dossier (`/strategies/[id]/docs`)
- Sticky **On this page** TOC with anchored sections (Summary, Readiness, Legs, Entry rules, Risk & governance, Kavach & adjustments, Exit & portfolio, Adjustments, Eligibility, Raw JSON).
- Copy controls for strategy ID and raw JSON; Download JSON + print/save-PDF action.
- Role-aware Edit in Builder (traders/admins only; read-only badge for others) via new `useOptionalAuth` hook; raw JSON collapsed by default with `break-all` wrapping.
- Read-only test mock updated for `useOptionalAuth`.

### Testing detail (`/testing/[id]`)
- Sticky page header keeps Refresh / Test All / Morning Check / PDF / Markdown / Emergency Stop reachable while scrolling.
- Section jump nav + anchored sections (Overview, Approvals, Morning Check, Bugs, Reports, History).
- **Why health can be capped** info control; config-hash mismatch banner with explanation and **Run Test All for current config**; error retry.

### Login (`/login`)
- Password show/hide toggle, Caps Lock warning, autofocus + autocomplete, return-path context when redirected.
- Specific error messages for invalid credentials, locked accounts and 429 rate limits; accessible alert (`role="alert"`, `aria-live`).
- Role-selector hint clarifies manual support-account Login IDs; sign-in guidance behind Help + info control; locked-account guidance.

## Sprint 2 remaining implemented items (this pass)

### Rule Templates (`/rule-templates`)
- Renamed page to **Risk Templates** with info description and read-only role note.
- Filters rail: search + mode, clear filters, status legend (all statuses + inactive).
- Empty state now includes risk-limit hint and a Clear filters action; source and manual strategy rows deep-link to External Source detail / Strategy dossier.

### External Sources (`/external-sources`, `/external-sources/[id]`)
- List: configuration-only banner with status legend + docs/Risk Templates links; search + status filter (incl. disabled) + clear filters; read-only role note; richer empty state with setup sequence hint and docs action; guardrails preserved.
- Detail: linkable sticky tabs (`?tab=catalog|mappings`); copyable source ID; role-aware read-only note; Route A binding card collapsible (expanded by default for writers); credentials/rotation/sync metadata kept in visible meta.

### Versions (`/versions`)
- Linkable tabs (`?tab=versions|compare|audit`); sticky search/author filter toolbar + clear; timeline rows with Latest badge; visible action buttons; JSON snapshot download; links to dossier/testing/readiness; filtered audit; richer rollback confirmation listing status/approval/sync impact; empty filter states.

### Adjustments (`/adjustments`)
- Consistent **Adjustments** title + info description; callout linking Builder Step 6 and Risk Templates; read-only badge/note; type and enabled-state filters + search + clear; result counts; filtered empty state; dependency-aware delete confirmation; responsive type grid.

### Library (`/library`)
- Linkable tab (`?tab=`), search + sort (name/market/complexity), result/read-only meta, "Open dossier" affordance, empty/search empty states with docs/Strategy Bank links; existing read-only card contract preserved.

### Compiler sessions (`/compiler/sessions`, `/compiler/sessions/[id]`)
- List: PageHeader with info description; design-aid-only note linking Builder; search + sort + clear; example title chips; visible delete button; accessible session links; no-match and richer empty states.
- Detail: consistent page header with session ID/links and info description; design-aid safety callout; missing-id fallback; ConversationWorkspace preserved.

### Backtest (`/backtest`)
- Empty-state "Before you run" guide; date-range presets (30/90/180 days); cost presets (zero/default/illustrative retail with disclaimer); inline validation hint; error state with Back to configuration; synthetic badge in title meta; results include Net vs Gross Return, fees/slippage; Trade log CSV + Result JSON export; trade filter (all/win/loss) and sort; no-match state.

### Knowledge (`/knowledge`)
- Sidebar collapse preference persisted; inline validation hints/aria-invalid for new entry title/content; Copy entry and Print actions in context panel; existing 3-column contract preserved.

### Docs (`/docs`, `/docs/[slug]`)
- Hub: search clear/hint, Esc clears, Start here card, category article counts + filter, result count, no-results state with reset/FAQ; preserved category grid contract.
- Article: reading progress bar, scrollspy active TOC section, Copy link, Print/PDF, copyable code snippet blocks, helpful feedback (local only), previous/next article navigation; preserved 3-column contract.

### Connectivity (`/connectivity`)
- Long permanent paragraph moved into title info description; visible meta states read-only/Stage 2 boundary; EngineConnectivity unchanged.

### Admin (`/admin`, `/admin/users`, `/admin/roles`)
- Overview: Refresh action, last-updated meta, metric cards link to Engine Connectivity, retry-metrics state, counts link to Users/Roles, structured Service Status replaces terminal decoration, access-denied explanation with dashboard link.
- Users: info description + role/status filters + clear, counts meta, create-user inline validation (name/email/duplicate/8-char password) with disabled reasons, accessible labels/autocomplete, deactivation guidance, richer delete confirmation; existing split/DataTable guardrails preserved.
- Roles: info description + system-count meta; permissions grouped by module with All/None per group, filter, tooltips, unsaved-changes indicator + Reset + sticky save bar, system-role protection warning and client delete guard, delete protection label in detail.

### Still planned (Sprint 3)
- `/strategy-factory/**` marketing surfaces, `/about`, `/guidelines`, redirect routes, title artwork (blocked: no DeepSeek image model / image credits).

## Verification
- Sprint 1: new guardrail test; P1 guardrail + 1920 E2E dashboard KPI count updated 6 → 4; full frontend suite **64 files / 574 tests** passed; tsc clean; deployed via staged build and live-verified with Playwright (no page errors).
- Sprint 2: new `ui-ux-sprint2-2027-01-02.test.ts`; full frontend suite **65 files / 581 tests** passed; tsc clean; deployed via staged build and live-verified.
- Sprint 2 remaining: new `ui-ux-sprint2-remaining-2027-01-02.test.ts`; full frontend suite **66 files / 593 tests** passed; tsc clean.
- No live activation, no orders; Gate 4 remains NOT SIGNED.
