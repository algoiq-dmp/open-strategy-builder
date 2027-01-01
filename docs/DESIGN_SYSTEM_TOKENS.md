# Design System Tokens v1 — Strategy Factory ↔ Kuber Alpha Web

Shared semantic contract for both UIs (Strategy Factory: Next.js + Tailwind CSS;
Kuber Alpha Web: Vite/React + plain CSS + Tailwind v4). Brand hues remain per-app
(Graphite & Gold vs Navy & Azure), while token **names, values and component
semantics** are aligned so future pages behave consistently.

## Shared tokens

| Token | Value | Purpose |
|---|---|---|
| `--ds-radius-sm` | `4px` | Inputs, small chips, compact buttons |
| `--ds-radius-md` | `8px` | Cards, panels, standard controls |
| `--ds-radius-lg` | `12px` | Modals, drawers, large panels |
| `--ds-space-1` … `--ds-space-8` | `4, 8, 12, 16, 20, 24, 32px` | Spacing rhythm |
| `--ds-focus-width` | `2px` | Keyboard focus outline width |
| `--ds-focus-offset` | `2px` | Keyboard focus outline offset |
| `--ds-type-floor` | `12px` | Minimum rendered text size |
| `--ds-status-success` | SF: `hsl(var(--market-bullish))` · KA: `var(--accent-green)` | Positive / active / passed |
| `--ds-status-warning` | SF: `hsl(var(--primary))` · KA: `var(--accent-warning)` | Caution / attention |
| `--ds-status-danger` | SF: `hsl(var(--destructive))` · KA: `var(--accent-red)` | Destructive / failed |
| `--ds-status-info` | SF: `hsl(var(--accent))` · KA: `var(--accent-blue)` | Informational / running |
| `--ds-status-neutral` | SF: `hsl(var(--muted-foreground))` · KA: `var(--text-muted)` | Neutral / unknown |

Both apps define this block at the end of their global stylesheet:
- Strategy Factory: `frontend/src/app/globals.css`
- Kuber Alpha Web: `KuberAlpha.Web/src/index.css`

## Typography

- Type floor: **12px** (`--ds-type-floor`). Strategy Factory enforces no
  arbitrary `text-[<12px]`; Kuber Alpha raised all CSS/inline/pseudo sizes to 12px.
- Base root size 16px; large desktop scales to 17px @1536 and 18px @1920 in both
  apps (SF: 16→17→18; KA: 16→17→18). Strategy Factory adds Presentation density
  at 19px root on ≥1536.
- Scale (Strategy Factory Tailwind): `text-xs` 12px → `text-sm` 14px → `text-base`
  16px → `text-lg` 18px → `text-xl` 20px → `text-2xl` 24px (multiplied by root
  scale at ≥1536). Kuber Alpha tokens: `--text-xs/sm` 12px, `--text-base` 13px,
  `--text-md` 13.5px, `--text-lg` 15px, `--text-xl` 18px, `--text-2xl` 20px, KPI
  24–28px. Page titles: SF 18px→20px at 2xl; KA 20px→24px at 1920.

## Focus & accessibility contract

- All interactive elements (`a`, `button`, `input`, `select`, `textarea`,
  `summary`, `[role="button"]`, `[tabindex]`) receive a **2px** visible outline
  with **2px** offset on `:focus-visible` (SF uses `--ring`; KA uses
  `--accent-primary`). Both use `:where(...)` + `!important` so utility
  `outline-none` classes cannot remove keyboard focus.
- Both apps support `prefers-reduced-motion` (SF: global duration override; KA:
  `data-reduced-motion` preference).
- Touch targets: at `pointer: coarse`, Operation buttons/table controls get a
  minimum 36px height (both apps).
- Skip link: SF root layout provides "Skip to main content" (focus-visible
  fixed banner); KA Layout provides the same.
- Status is never communicated by color alone: badges/chips always render text.

## Components & page patterns

| Pattern | Strategy Factory | Kuber Alpha Web |
|---|---|---|
| Page header | `PageHeader` (title 18/20px, subtitle/meta, actions, help trigger) | `.page-header` / `PageHeader` primitives |
| Page container | `PageContainer` `full` / `prose`; responsive padding tokens 16→24→32px | `.page-container` full width; `.app-main` padding tokens 16→24→32px |
| Cards | `Card` (radius `--radius` = 8px, border `border`, surface `card`) | `.card` (radius `--radius` 8px, border `var(--border)`, surface `var(--bg-card)`) |
| Tables | `DataTable` (compact/comfortable density, sticky header + optional first column, viewport scroll, saved sort/columns) | `DataTable` + `.dt__*` (saved views, column picker, density, CSV) with sticky headers |
| KPI strips | `.kpi-strip` auto-fit 190px (220px @1920); dense 160px @1920; `.kpi-tile` | `.kpi-grid`, `.td-kpi-grid`, `.sd-kpi-grid`, `.em-summary-grid` auto-fit 170/190px |
| Workbench | `.workbench-grid` (260/1fr/360 → 280/1fr/400; AI variant) | `.grid-2` / `.grid-3` + flexible page grids |
| Reading | `.reading-layout` (250 / max 820px / 250) | n/a (no docs reader UI) |
| Management | `.management-shell` (240 + 1fr), `.management-split` (1fr + 380) | `.settings-layout` / `.settings-grid` auto-fit |
| Modals / drawers | Responsive widths: `2xl:max-w-lg/3xl`, drawer `2xl:max-w-[560px]`, command palette 780px @2xl | `Modal` default width 620px, `Drawer` default 520px, command palette `min(780px, 100%)` @1536, `max-width: 92vw` cap |
| Status badges | `Badge` variants success / warning / destructive / info / neutral / accent using semantic tokens | `.badge` variants + `--accent-green/red/warning/primary` |

## Display preferences

| Preference | Strategy Factory | Kuber Alpha Web |
|---|---|---|
| Density | Compact / Comfortable / Presentation (`data-density` on `<html>`; Settings → Appearance; `Ctrl+Shift+D`) | Compact / Comfortable / Presentation (`data-density` on `<html>`; Settings → Layout density; `ka-preferences-v1`) |
| Focus mode (hide chrome) | `data-focus-mode="true"` hides sidebar/topbar, reclaims full viewport; topbar toggle + Settings + `Ctrl+Shift+F`; Esc exits; floating "Exit focus mode" | `data-focus-mode="true"` hides sidebar/header/footer, reclaims full viewport; Settings → Focus Mode checkbox; floating "Exit focus mode" button |
| Reduced motion | OS `prefers-reduced-motion` | `data-reduced-motion` + high-contrast + color-blind modes + UI scale |
| Theme | Dark (Graphite) / Light (Paper) via next-themes | Dark / Light via theme preference |

## Rules for new UI

1. No arbitrary font size below 12px; use the type scale.
2. Operational pages use the fluid container (no page-level `max-w-*` caps);
   prose caps only for long-form reading.
3. Use `--ds-radius-*`, `--ds-space-*`, `--ds-focus-*`, `--ds-status-*` names for
   shared components; brand hue tokens stay app-specific.
4. Every interactive control needs an accessible name (`aria-label` for icon-only
   buttons) and must show the focus outline.
5. Status must include text/icon in addition to colour.
6. Data tables should use the shared table primitive with sticky header, saved
   preferences and viewport-height scroll on full-page list screens.
