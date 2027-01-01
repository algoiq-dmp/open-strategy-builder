# Sprint 9C — Non-Route-A Backlog Report (P0-02, P0-03, P1-02, P1-04, P1-05)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Complete the non-Route-A backlog items listed in Option 9C where internal code/decisions/tests are possible, and report external blockers honestly.
**Boundary:** No live/PAPER trading, no orders/activation, no approvals created, no secrets printed/committed; Gate 4 **NOT SIGNED**.

| Item | Status | Summary |
|---|---|---|
| **P1-04** Legacy templates/library | **COMPLETED (internal)** | Decision: **repair** (not retire). `/templates` read-only legacy `TemplateItem[]` with honest fields/no fake metrics/no click affordance; `/templates/library` returns `LibraryItem[]` of READY/ACTIVE strategies with dossier links; help/tests/docs updated; live API/Playwright verified (27 library cards, templates empty state, `.cursor-pointer` 0). Details: `P1_04_TEMPLATES_LIBRARY_DECISION_AND_IMPLEMENTATION.md`. |
| **P1-02** Daily Vega boundary probe | **COMPLETED (internal; live PAPER evidence pending P0-03)** | New fail-closed read-only probe calls Kuber Alpha login + `/api/v2/vega/status` (no direct Vega; `/api/health` no longer used as green); wired into daily `vega_connected`; explicit `NOT_VERIFIED`/error codes; 20-item checklist retained; 6 probe tests + checklist case pass. Details: `P1_02_VEGA_BOUNDARY_PROBE_IMPLEMENTATION.md`. |
| **P1-05** Test hardening & verification | **COMPLETED (internal; staging e2e unavailable)** | Strengthened weak `services.test.ts` (16 contract tests), added templates/library contract tests (5 backend + 5 frontend), metrics DB-failure tests (2), role hierarchy matrix (+1), DTO contract alignment for Route A routes; full backend **71 files/786 passed/66 skipped**, frontend **54 files/488 passed**, scratch integration **13 files/66 tests passed** from zero (27 migrations), tsc/build/prisma validate/verify readiness pass; `test:integration:scratch` and `route-a:local-rehearsal` documented. Details: `P1_05_TEST_HARDENING_AND_VERIFICATION_EVIDENCE.md`. |
| **P0-02** SF→KA Ka2 identity / B-1 mapping / sub-login attribution | **BLOCKED_EXTERNAL (not started)** | Requires owner decisions not supplied: Sub Login ownership map for 27 strategies, canonical ID policy/registration workflow, who verifies `ka2_strategy_set_mapping`, execution attribution path, `EnforceCanonicalStrategyId` timing, and Kuber Alpha repo coordinated branch/change owner. No mapping was guessed; no change made to Kuber Alpha repo or legacy sync/27 links. Inputs checklist remains `P0_02_P0_03_REQUIRED_INPUTS.md`. |
| **P0-03** Vega RuleBook PAPER read-only readiness evidence/restore | **BLOCKED_EXTERNAL (not started)** | Requires explicit read-only PAPER probe approval, safe credential channel (ignored env/vault only), Kuber/Vega owner coordination for processor session/books restore and evidence handling approval. No live probe was executed and no PAPER readiness claim is made. P1-02 probe helper is ready to consume the documented `/api/v2/vega/status` boundary once approved. |

---

## 1. Verification snapshot

- Backend: `tsc --noEmit`/`npm run build` exit 0; full unit/contract **71 files passed / 13 skipped (84); 786 passed / 66 skipped (852)**.
- Scratch PostgreSQL 17: all 27 migrations applied from zero; full integration **13 files / 66 tests passed**; scratch DB dropped. No application DB writes except additive migrations `20270105000000`/`20270105000001` already applied for Route A schema bugfixes found by 9B; Route A tables remain 0 rows.
- Frontend: `tsc --noEmit` exit 0; full **54 files / 488 passed**; help PDF 52 articles / 11 categories / 305 sections / 57 pages.
- Live deploy: `scripts/deploy.ps1` exit 0; API PID 31588 / web PID 50908; smoke 8/8; `/api/templates` array 0; `/api/templates/library` array 27; Playwright `/library` 27 cards + `/templates` empty state with 0 `.cursor-pointer` and 0 page errors.
- Governance: 27 strategies READY / 0 ACTIVE; `verify:readiness` 14/14; Route A flags OFF; Gate 4 NOT SIGNED.

## 2. What remains open (external)

- **P0-02:** owner decisions + Kuber Alpha cross-repo implementation/verification.
- **P0-03:** explicit read-only PAPER probe approval + safe credentials + Vega/processor session/books restoration; live P1-02 boundary evidence follows P0-03.
- **P2/P3** items (not part of 9C scope) remain unstarted per Phase D plan.
- Route A Sprint 8 (PAPER E2E/finding closure) remains blocked on E1–E8 + written sign-off; 9B local simulator rehearsal is internal-only and does not close findings.
