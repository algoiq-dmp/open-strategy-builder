# Strategy Factory UI/UX Improvement Report — 2027-01-01

**Target:** `E:\algo strategy builder\frontend`
**Mode:** UI/UX only. No backend contract, API route, schema, DB or flag changes. No activation, orders, paper/live claim or fake readiness introduced.
**Owner decision honoured:** no PAPER trading/testing claims — the default environment label is now `LOCAL` (non-production) and integration/validation surfaces state that paper/live validation and execution belong to **Kuber Alpha**.

---

## 1. Audit — what was found (file paths)

### 1.1 Mock / hardcoded / fabricated data
| Finding | Path | Action |
|---|---|---|
| Canned "DEMO — canned knowledge answers" assistant with `mockResponses` (Iron Condor / default) and a fake 1.5 s delay | `frontend/src/components/strategy-factory/ai-ask.tsx` | Replaced with a real `POST /api/llm/generate` call. Unconfigured / unauthenticated visitors get the real error and an honest "Assistant unavailable" state; no sample answers. |
| Capability counters animated from `Math.floor(Math.random() * 500) + 100` ("+142", "+389"…) presented as platform metrics | `frontend/src/components/strategy-factory/animated-kpis.tsx` | Rewritten as a static capability grid with honest labels/descriptions and no invented numbers. |
| `PAPER` environment label defaulted from `NEXT_PUBLIC_APP_ENV || "paper"` in sidebar/topbar + tooltip "Paper environment — no real orders are routed" | `frontend/src/components/layout/sidebar.tsx`, `frontend/src/components/layout/topbar.tsx`, `frontend/.env.example`, `frontend/.env.local` | Default label `LOCAL`; tooltip states Strategy Factory never routes orders or runs paper trading. |
| Marketing/API copy claiming paper trading inside Strategy Factory and a non-existent `POST /api/strategy-factory/paper-trade` endpoint | `frontend/src/app/strategy-factory/page.tsx`, `frontend/src/app/strategy-factory/api/page.tsx`, `frontend/src/app/strategy-factory/docs/page.tsx`, `frontend/src/app/strategy-factory/architecture/page.tsx`, `frontend/src/components/strategy-factory/hero-section.tsx`, `frontend/src/components/strategy-factory/lifecycle-workflow.tsx`, `frontend/src/data/strategy-factory/testing.ts`, `frontend/src/app/strategy-factory/testing/page.tsx`, `frontend/src/app/strategy-factory/certification/page.tsx` | Reworded to "Kuber Alpha validation/handoff"; paper-trade endpoint removed; status wording states validation is external (Kuber Alpha). |
| "Certification Deliverables (15/15 Complete)" unverified completeness claim | `frontend/src/app/strategy-factory/testing/page.tsx` | Heading changed to "Certification Deliverables (reference checklist)". |
| Metadata description "…paper-trading platform" | `frontend/src/app/layout.tsx` | Reworded; explicitly notes Strategy Factory never routes orders. |
| About page "Service layer with graceful mock fallback" | `frontend/src/app/about/page.tsx` | Reworded to DTO-validated API endpoints + explicit unavailable states. |
| Testing page KPI "Paper Approved / Ready for paper validation" | `frontend/src/app/testing/page.tsx`, `frontend/src/app/testing/[id]/page.tsx`, `frontend/src/components/testing/approval-centre.tsx` | Relabelled as "Validation approved" / "Validation stage (PAPER)" with note "not run in SF". Backend `PAPER_APPROVE` action identifiers are unchanged (API contract). |
| External Sources page showed the "No external sources yet" empty state when the API failed | `frontend/src/app/external-sources/page.tsx` | Added real error branch (`ErrorState` with retry, table hidden on error). |

Confirmed **no other mock arrays** in services: `frontend/src/services/backend-service.ts`, `enterprise-service.ts`, `backtest-service.ts`, `llm-service.ts` call real API endpoints. Backtesting is backend synthetic-path and already labelled "SYNTHETIC PATHS" on `/backtest`. Certification page (`strategy-factory/certification`) and SVL checklists are reference/self-assessment data saved in `localStorage`, not runtime results; copy clarifies external ownership where relevant.

### 1.2 Small / squinty text
- **1494 `text-xs` (12 px) occurrences across 112 `.tsx` files**, including primary labels, inputs, table cells, nav items, buttons and descriptions (e.g. `dashboard/page.tsx`, `readiness/page.tsx`, `strategies/page.tsx`, `testing/page.tsx`, `testing/[id]/page.tsx`, `external-sources/page.tsx`, `connectivity-console.tsx`, `dxcc-engine-connectivity-panel.tsx`, `builder/steps/leg-builder-step.tsx`, `builder/kavach-adjustment-rules-section.tsx`, `ai-builder/preview-panel.tsx`, `settings/page.tsx`, `admin/*`, `components/layout/*`).
- Sidebar nav items rendered at arbitrary `text-[13px]`; page titles at `text-lg/xl` (18–20 px) instead of the 22–24 px scale; KPI values at 21.6 px (`1.35rem`) and KPI labels/sub at 12 px; management rail links at 12 px.
- No arbitrary `text-[9px]/[10px]/[11px]` remained in source (prior guard), but Tailwind's default `text-xs` was still 12 px on readable content.

### 1.3 Icons / accessibility
- Emoji used as UI icons: `strategy-factory/certification/page.tsx` (`✓ ✗ ⚠ 🔒` in select options and status), `strategy-factory/testing/svl/page.tsx` (`✓ ✗ 🔒`), `strategy-factory/certification/reports/[name]/page.tsx` (18 emoji report icons), `strategy-factory/guidelines/page.tsx` (`❌`), `testing/[id]/page.tsx` and `approval-centre.tsx` (`✓` in toasts/buttons), `builder/steps/outputs-step.tsx` (`✓` badge).
- Icon-only controls without accessible name: knowledge sidebar collapse, close new-entry, saved-report delete link/button, SVL expand row, compiler send button, voice input button, help clear-search, strategy doc download, report back link, external-source edit/rotate/delete buttons.
- Inconsistent Lucide sizes (12–14 px) on row actions/section icons in dashboard, strategies, builder context panel, topbar.

### 1.4 Visual / state issues
- Dashboard had no "System status" surface from real health data (API health existed in `hooks/use-backend-health.ts` but was not shown on the dashboard).
- Ad-hoc error blocks and status badges across pages; no single error/status primitive.
- DataTable body cells rendered 12 px and compact rows were 33 px (below 44 px guideline).
- Connections/alerts/console sections used `text-xs` card titles and dense 12 px descriptions.

---

## 2. Shared foundation introduced

### 2.1 Typography scale (tokens + Tailwind)
- `frontend/tailwind.config.ts`: `fontSize` extended with `xs` = **13 px**, `sm` = **14 px**, `base` = **15 px**, and semantic aliases `meta` (13), `label` (14), `body` (15), `section` (17), `kpi` (28 compact / up to 32 on large desktops).
- `frontend/src/app/globals.css`:
  - `--ds-type-meta: 13px`, `--ds-type-label: 14px`, `--ds-type-body: 15px`, `--ds-type-section: 17px`, `--ds-type-title: 22px`, `--ds-type-kpi: 30px` (kept `--ds-type-floor: 12px` token for existing guard).
  - Body base font-size 15 px / line-height 1.5.
  - Shared helpers: `.ds-page-title`, `.ds-section-title`, `.ds-body`, `.ds-label`, `.ds-meta`, `.ds-kpi-value`, `.ds-table` (`th` metadata 13 px uppercase, cells 14 px).
  - `.kpi-tile__label/.kpi-tile__sub` = 13 px, `.kpi-tile__value` = 28 px (32 px at 1920); `.management-rail__link` = 14 px / 8×10 padding.
- Existing Graphite & Gold tokens, local/system font stack (no Google Fonts import) preserved.

### 2.2 Shared components
- **New `StatusBadge`** (`frontend/src/components/ui/status-badge.tsx`): icon + label + optional tooltip for tones success/warning/danger/info/neutral/pending; colour never the only signal.
- **New `ErrorState`** (`frontend/src/components/ui/error-state.tsx`): what failed, real error message, optional request id, retry action with spinner.
- **Upgraded `EmptyState`** (`frontend/src/components/ui/empty-state.tsx`): Lucide `Inbox` default icon, title, description, optional `hint` (reason/next step), 14 px description.
- **`Input` / `Select` / `Label`** (`components/ui/input.tsx`, `select.tsx`, `label.tsx`): defensively convert caller `text-xs` to `text-sm`, so form controls and labels can never render below 14 px.
- **`Button`** (`button.tsx`): `sm` and `terminal` variants use `text-sm` (14 px).
- **`DataTable`** (`data-table.tsx`): table uses `.ds-table`, body cells `text-sm`, headers 13 px, compact rows 44 px / comfortable 52 px, virtualisation math updated to match.
- **`PageHeader`** (`layout/page-header.tsx`): title `22px` → `24px` at 2xl, subtitle 14 px/24 px line height, meta 13 px.

### 2.3 Global shell
- **Sidebar** (`layout/sidebar.tsx`): nav items `text-sm` 14 px with min-height 36 px, search input 14 px, icon sizes normalised, footer name 14 px, default environment label `LOCAL`.
- **Topbar** (`layout/topbar.tsx`): quick actions / account menu / search trigger 14 px, added Lucide `Plus` for New Strategy, default `LOCAL`, honest tooltip.

---

## 3. Per-page / surface changes

| Surface | Files | Changes |
|---|---|---|
| Dashboard `/dashboard` | `src/app/dashboard/page.tsx` | Added real **System status** panel (`useBackendHealth`: API state, latency, uptime, environment, last checked) with `StatusBadge`; `ErrorState` for Strategy Bank and sync failures; `StatusBadge` for readiness stages; KPI tile classes; row names/links 14 px, meta 13 px, 16 px icons; workflow cards 15 px titles, 14 px descriptions/links. Fixed layout/testids (`dashboard-deck`, 6 KPI tiles, 12-col body, workflow strip order) preserved. |
| Readiness `/readiness` | `src/app/readiness/page.tsx` | Import-never-activates banner 14 px, `ErrorState` with retry, KPI tiles use `.kpi-tile__*`, sync states use `StatusBadge`, table cells 14 px, action links 14 px. Honest blocker/score text unchanged (advisory only, fail-closed gates). |
| Strategies `/strategies` | `src/app/strategies/page.tsx` | Error state (`ErrorState` + retry), Lucide `Download/FileText/Plus/Trash2` replace inline SVGs, 16 px action icons, 14 px row name/actions, 36 px header controls. Kept grid track contract for P1/P2 tests. |
| External Sources `/external-sources` | `src/app/external-sources/page.tsx` | Real error branch, table hidden on error, aria-labels on edit/rotate/delete icon buttons, 16 px icons, readable banner text. `break-all text-xs text-muted-foreground` kept for existing guard assertion (now 13 px metadata). |
| Connectivity `/connectivity`, `/settings` panels | `components/connectivity/connectivity-console.tsx`, `dxcc-engine-connectivity-panel.tsx`, `engine-connectivity.tsx` | Console form inputs and buttons 14 px, tables 14 px, card titles 15 px, descriptions/errors 14 px; labels 14 px; remaining `text-xs` are micro/upper-case metadata (13 px). Truthful status fields unchanged (no fake connected states). |
| Builder `/builder` | `src/app/builder/page.tsx`, `components/builder/*` (context panel, wizard sidebar, steps, rule/json editors), `json-object-editor`, `kavach-adjustment-rules-section` | Step nav labels 14 px, context-panel links 14 px + 16 px icons, errors 14 px, all inputs/selects/textareas/labels 14 px, sticky action bar/step nav retained. No react-flow canvas exists in this builder route, so no canvas zoom/minimap added. |
| AI Builder `/ai-builder` | `src/app/ai-builder/page.tsx`, `components/ai-builder/preview-panel.tsx`, `chat-thread.tsx` | Section headings 14–15 px, config values 14 px, meta 13 px, message bubble 14 px/24 px line height, textarea 14 px. |
| Testing `/testing`, `/testing/[id]` | `src/app/testing/page.tsx`, `testing/[id]/page.tsx`, `components/testing/approval-centre.tsx` | Error card and sub-copy 14 px, table counts 14 px, headings 14–15 px, emoji ✓/✗/⚠/🔒 removed, "PAPER" approval copy clarified as validation stage, input/buttons 14 px. |
| Settings `/settings`, Admin `/admin*`, Login `/login` | `src/app/settings/page.tsx`, `admin/page.tsx`, `admin/users/page.tsx`, `admin/roles/page.tsx`, `login/page.tsx`, `components/settings/kuber-alpha-integration-card.tsx` | Card titles 15 px, descriptions/helpers 14 px, labels/inputs/selects 14 px, login hint/footer/error 13–14 px; rail links 14 px via CSS. |
| Libraries / Templates / Versions / Adjustments / Rule Templates | `library/page.tsx`, `templates/page.tsx`, `versions/page.tsx`, `adjustments/page.tsx`, `rule-templates/page.tsx` | Inputs/selects 14 px, readable descriptions 14 px, action links 14 px, table cells 14 px, metadata stays 13 px. |
| Knowledge / Docs / Help / About / Guidelines | `knowledge/page.tsx`, `docs/*`, `components/help/help-panel.tsx`, `about/page.tsx`, `guidelines/page.tsx` | Section headings 15–16 px, action links/controls 14 px, emoji removed, icon-only controls labelled; help panel headings 14 px. |
| Strategy Factory marketing / public pages | `src/app/strategy-factory/**`, `src/components/strategy-factory/*` | Removed mock assistant + random counters; body prose raised to 15 px on marketing pages; headings/statuses readable; report viewer icons converted to Lucide; no paper-trading claims; env/description metadata corrected. |
| Compiler | `components/compiler/chat-input.tsx`, `voice-input.tsx`, `conversation-workspace.tsx` | Send/mic icon-only buttons labelled, inputs 14 px. |
| Global `text-xs` codemod | 74 files under `frontend/src/**` | `text-xs` on `<input>/<select>/<textarea>/<table>` and `text-xs font-medium` primary labels lifted to `text-sm`; `text-xs` theme value lifted to 13 px so remaining metadata/micro-labels never render at 12 px. 1494 → 846 `text-xs` occurrences, all now 13 px metadata/micro-labels. |

**Tests updated legitimately**
- `src/__tests__/ui-p0-guardrails.test.ts`: PageHeader title expectation (22/24 px scale + 14 px subtitle).
- `src/__tests__/approval-centre.test.tsx`: toast strings no longer include the emoji ✓.
- **New** `src/__tests__/ui-ux-2027-01-01.test.ts` (10 guard tests): typography scale tokens, CSS tokens/helpers, shared primitives exported, 14 px control enforcement, no canned AI answers, dashboard real-health/system-status wiring, LOCAL env default, no emoji icon characters, icon-only accessible names, no sub-12px arbitrary utilities.

---

## 4. Before / after (descriptions; no fabricated data)

| Page | Before | After |
|---|---|---|
| `/login` | 12 px subtitle/hint/footer; inline-error SVG | 14 px subtitle, 13 px hint, 14 px error text, labelled controls; same accessible form and "Sign In" button. |
| `/dashboard` | 12 px row names/metadata/links, 12 px descriptions, no system status section, raw error block | 22–24 px page title, 28–32 px KPI values, 14 px row names/actions, 13 px metadata, `StatusBadge` for readiness stage, real `System status` panel from `/api/health`, shared `ErrorState` retry, 15 px workflow descriptions. |
| `/readiness` | 12 px banner/table cells/labels, ad-hoc badges | 14 px fail-closed banner, `.kpi-tile` scale, `StatusBadge` sync states, 14 px table cells, shared error retry. |
| `/strategies` | 12 px row name/actions, inline SVG action icons | 14 px row name/actions, Lucide icons 16 px, labelled delete/drag controls, `ErrorState` retry. |
| `/strategy-factory` | Fake "Ask Strategy Factory AI (Demo)" canned answers; random "+xxx" capability counters; "Paper Trading" workflow steps | Real `/llm/generate` assistant with honest unavailable state; static capability grid (no invented numbers); "Kuber Alpha Validation" wording; 15 px marketing prose; no PAPER/PAPER-readiness claims. |
| `/external-sources` | API error rendered empty "No sources yet", 12 px controls | ErrorState with API error + retry, table hidden, 14 px controls/buttons, labelled icon actions. |
| `/connectivity` | 12 px card titles/tables/descriptions | 15 px card titles, 14 px tables/descriptions/labels, rest 13 px micro metadata; truthful statuses preserved. |
| `/builder` | 12–13 px nav labels/inputs/check details | 14 px step labels, inputs, labels, context links; 13 px helper details; 16 px icons; sticky chrome retained. |

---

## 5. Verification actually run

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit --pretty false` | **Exit 0** |
| Full Vitest suite | `npx vitest run --pool=forks --maxWorkers=2 --reporter=dot` | **55 files, 501 tests passed** (previous run 55 files / 499 passed + 2 emoji-string failures fixed) |
| New/updated guardrails | `npx vitest run src/__tests__/ui-ux-2027-01-01.test.ts src/__tests__/ui-p0-guardrails.test.ts --environment=node` | **2 files, 16 passed** |
| Production build | `npx next build` | **Compiled successfully**, 50/50 static pages generated, all routes listed (after clearing `.next` cache) |
| Bundle budget (advisory) | `npm run bundle:budget` | `[budget]` reports 2 routes above the 250 kB advisory ceiling: `/builder` 259.6 kB and `/strategies/[id]/docs` 250.8 kB (script unchanged; advisory only) |
| Public runtime smoke | `npx next start -p 8097` (temporary, stopped after) | `/login` 200; `/strategy-factory` 200 (contains "Ask Strategy Factory AI", does **not** contain "canned knowledge"); `/dashboard` 307 auth redirect as expected |
| Emoji / sub-12 audit | source scans | 0 emoji icon characters in previously offending surfaces; 0 arbitrary sub-12px utilities; 0 mocked assistant responses |

**Known limitations**
- Full Playwright P0–P3 / a11y / screenshot suites and the deployed runtime were **not** re-run in this pass (they require login credentials and a running deployed app). Typecheck, unit/guard tests, production build and a temporary-server public smoke were run instead.
- Bundle budget advisory flags `/builder` and `/strategies/[id]/docs` slightly above 250 kB; no budget config or lazy-loading split was changed in this pass.
- Some legacy inline SVGs remain (e.g. compiler send/mic, help clear-search) though they now carry accessible names; not every one converted to Lucide.
- Dense desktop grids (builder inline leg grids) keep compact height tokens (h-8/h-9) rather than 44 px touch targets; coarse-pointer global rule from P3 still applies.
- Tables remain horizontally scrollable on narrow screens; a stacked-card mobile fallback was not implemented for every table.
- Certification and SVL checklists remain local/reference self-assessment tools, not backend-verified results.

---

## 6. Remaining (needs backend fields, design decisions or owner approval)

1. **Recent activity on Dashboard** — no audit-feed endpoint is exposed for the dashboard; left out rather than fabricating entries.
2. **Per-strategy preflight blockers on Readiness** — current blockers come from readiness score/sync/test data only; surfacing Kuber Alpha preflight blocker details needs a backend response field.
3. **Approval stage naming** — backend contract still names the stage `PAPER_APPROVE` / `paperTradingVerifiedBy`; UI copy calls it "Validation stage (PAPER)" to avoid claiming SF runs paper testing. Renaming the contract needs backend + owner approval.
4. **Flow canvas features** (zoom/fit/minimap/node styling) — this repository's Builder is a 10-step form wizard with context panel, not a node canvas; adding a canvas would be a product decision, not a UI tweak.
5. **Full-screen/marketing screenshots** — generated screenshots were not captured in this pass (no auth session); P0–P3 Playwright screenshot specs remain available for the next deployed verification run.
6. **External provider live status** — shown strictly from real API/config (CONFIG_ONLY / BLOCKED_OWNER / DXCC read-only snapshot); no provider status was invented.

**Explicit compliance statement:** no fake data, no hardcoded demo arrays, no invented metrics, no flag toggles, no strategy activation, no orders and no PAPER/live readiness claims were introduced. All changes are confined to `frontend/` UI files, frontend tests and this report.
