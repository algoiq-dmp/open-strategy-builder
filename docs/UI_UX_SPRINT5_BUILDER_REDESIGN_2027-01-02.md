# Manual Strategy Builder — Redesign Concept & Sprint 5

**Date:** 02 January 2027
**Problem:** The Manual Strategy Builder was a long single-column stack of large Cards with generous padding, repeated step headings, duplicate in-step Continue buttons and a floating help button overlapping the sticky bottom navigation. Users had to scroll heavily within each step.

## Redesign concept — "Viewport-first Builder"

1. **Sticky step toolbar instead of repeated headings:** the top sticky bar now carries the step counter (`1/10`), current step title, step-specific Help trigger and an info popover with the step description + save rules. Repeated in-step intro headers are hidden in the live workspace only (standalone step components keep them for tests/reuse).
2. **Two-column step canvas on xl+:** `StepContainer` now supports `layout="grid"` (two columns at ≥1280px) and `layout="stack"` (full-width rows). Wide steps use stack; most forms use a 2-column canvas. Dense/wide cards span both columns (Market & Eligibility, re-hedge rules, custom journal fields, compile card, governance section, AI panels, exit enable bar).
3. **Compact card density:** scoped CSS module reduces Card `p-6` padding to 0.75rem inside the step region, tightens `space-y-4/6`, trims textarea min-height and keeps card headings compact — without touching shared Card primitives on other pages.
4. **Less duplication:** duplicate in-step Continue/Back footer rows are hidden (the sticky bottom Previous/Next/Finish bar is authoritative). Family cards are compact (smaller padding, 2-line description, one-line leg summary) with full details preserved in the card tooltip.
5. **Unobstructed navigation:** global floating Help FAB is hidden on `/builder` (the builder already exposes step help in the toolbar), fixing the overlap with the sticky Next / Finish & Save button.
6. **Faster stepping:** compact validation alert (`max-h-32`, scrollable) and the existing step-focus management.

## Measured result (live local runtime)

| Viewport / step | First grid pass (before family compaction) | After compaction | Final combined redesign (with collapsible sections) |
|---|---|---|---|
| 1440×900, step 1 (`?new=1`) | 1658px content height (client 844) | 1215px | **667px = client 667 — fits viewport, no scroll** |
| 1920×1080, step 1 (`?new=1`) | 1919px content height (client 1024) | 1413px | **828px = client 828 — fits viewport, no scroll** |
| 1440×900, step 2 Leg Builder (saved strategy) | — | — | 982px / client 826 (~1.19 screens) |

Live measurements on the running local build. Final layout combines the two-column grid + compact density with the concurrent collapsible-section workstream: only the primary section is open by default and secondary cards collapse to headers, so step 1 fits the viewport with zero inner scroll. The earlier single-column layout was taller still (every card stacked vertically with `p-6` padding), though its exact pre-change height was not captured before editing.

- Step 1: `Select Family` and `Strategy Details` render side by side at 1440/1920; `Market & Eligibility` spans both columns.
- Leg Builder and Adjustment Studio stay full-width stack layouts.
- No horizontal overflow; help FAB hidden; Next advances to `2/10 · Leg Builder` and focuses the step region.
- Final verification: `tsc --noEmit` clean; full frontend **71 files / 635 tests passed**; `frontend/e2e/builder-redesign.spec.ts` **3/3 passed** against the deployed local runtime (login via local support-admin credentials); no page errors.
- Automated gates: `frontend/e2e/builder-redesign.spec.ts` (requires `E2E_LOGIN_ID`/`E2E_LOGIN_PASSWORD`) plus `ui-ux-sprint5-builder-redesign-2027-01-02.test.ts`.

## Files changed

- `frontend/src/components/builder/step-container.tsx` — `layout` prop, grid/stack classes, `builder-step-container` / `builder-step-card` markers.
- `frontend/src/components/builder/builder-redesign.module.css` — scoped compaction styles.
- `frontend/src/app/builder/page.tsx` — sticky step toolbar header, scoped step region, compact validation alert.
- `frontend/src/components/builder/steps/*.tsx` — all 10 steps switched to `layout`; duplicate footer rows hidden; wide cards span 2 columns; family selector compacted.
- `frontend/src/components/help/help-button.tsx` — hide FAB on `/builder` to prevent sticky nav overlap.
- Tests/docs: Sprint 5 guardrail test, builder redesign Playwright spec, updated P1 guardrail, this document.
