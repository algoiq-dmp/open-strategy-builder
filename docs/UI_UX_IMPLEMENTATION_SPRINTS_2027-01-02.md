# UI/UX Page Audit — Sprint Implementation Plan

**Date:** 02 January 2027
**Source:** `docs/UI_UX_PAGE_AUDIT_2027-01-02.md` (10 suggestions per page, 52 route entries).
**Constraint:** no live activation, no orders, Gate 4 remains **NOT SIGNED**. Existing dirty files from concurrent work (e.g. `ai-builder/*`, `globals.css`, backend files) are not staged or overwritten.

## Sprint map

| Sprint | Theme | Pages / surfaces | Status |
|---|---|---|---|
| **Sprint 1** | Shared foundations + core workflow pages | `usePersistentState`; Dashboard; Strategy Bank; Builder; Testing (Master Control); Readiness; Settings | In progress |
| **Sprint 2** | Detail, configuration & admin workspaces | Testing detail; Strategy dossier; Rule Templates; Templates; External Source detail; Versions; Compare; Adjustments; Import; Library; Compiler sessions; Backtest; Knowledge; Docs hub/article; Connectivity; Admin / Users / Roles; Login | Planned |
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

## Verification
- Added Sprint 1 guardrail test file; updated P1 guardrail and 1920 E2E dashboard KPI count from 6 → 4.
- Run `tsc --noEmit` + targeted tests + full frontend suite before commit; deploy via staged build after Sprint 1.
