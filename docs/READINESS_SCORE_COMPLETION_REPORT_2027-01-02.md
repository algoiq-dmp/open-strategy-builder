# Strategy Builder Readiness with Kavach Parameters & Adjustment Trades — Completion Report

**Date:** 02 Jan 2027
**Branch:** `feature/route-a-alignment`
**Status:** **PHASES 0–5 COMPLETE — IMPLEMENTED & VERIFIED (advisory only; no activation/orders)**
**Spec:** `docs/READINESS_SCORE_WITH_KAVACH_AND_ADJUSTMENTS_2027-01-02.md`
**Shared vectors:** `docs/contract-parity/builder-readiness-vectors.json`
**Evidence:** `docs/readiness-score-evidence-2027-01-02.json`

---

## 1. Outcome

Strategy Factory now computes a **Strategy Builder readiness score (0–100)** with explicit components for **core configuration, entry/exit/risk, Kavach parameters, adjustment plan/actions and read-only adjustment-trade evidence**, while preserving the existing **Kuber Alpha handoff readiness score** and all existing caps/metrics:

| Component | Max | Source |
|---|---:|---|
| Core structure | 20 | Strategy name/family/market/enabled valid legs |
| Entry / exit / risk | 20 | Entry rules, exit, stop loss, riskPolicy final stop, position/portfolio limits |
| Kavach parameters | 25 | Canonical `validateAdjustmentPlan` validity, monitoring/session, identity, enabled-stage triggers, riskPolicy consistency |
| Adjustment plan / actions | 20 | Enabled stages/triggers/constraints, legacy adjustments validity, adjustment policy limits |
| Adjustment-trade evidence | 15 | Read-only Kuber Alpha Kavach adjustment-status evidence (`READY` only awards points) |
| **Total** | **100** | Fail-closed caps/blocks apply; runtime evidence unavailable/not-exercised caps at 80 |

Runtime evidence statuses: `UNAVAILABLE`, `NOT_EXERCISED`, `ATTENTION`, `FAILED`, `READY`. Evidence is never fabricated; unavailable/not-exercised states are explicitly labelled and never award runtime points. Existing handoff score (tests 35 / health 20 / safety 15 / sync 20 / link 10) and caps are unchanged.

---

## 2. Completed phases & commits

| Phase | Commit | Delivered |
|---|---|---|
| **0 — Spec freeze** | `278bc52` | Approved two-score model, weights/caps/blocker codes/runtime rules, shared `BuilderReadinessFacts` contract and 12 conformance vectors; docs only. |
| **1 — Pure engine** | `a7b7491` | `frontend/src/lib/strategy-builder-readiness.ts`: exact scorer, Strategy facts extraction (canonical `validateAdjustmentPlan`), read-only Kavach runtime classifier, blocker/cap message mappings; `buildBuilderSummary` exposes readiness; **29 tests**. |
| **2 — Builder UI** | `e778562` | `builder-readiness-section.tsx` score/breakdown/cap/blockers with step navigation + inline summary; context panel read-only fetch for saved strategies only; unsaved drafts show honest unavailable state; **5 UI tests**. |
| **3 — Backend mirror** | `c15a94f` | `backend/src/modules/strategy-testing/builder-readiness.ts` parity scorer/extractor; `readiness-summary.ts` builder/Kavach/adjustment metrics; `strategy-testing.service.ts` per-strategy `builderReadiness` + `builderReadinessSummary`; Prometheus gauges + `KuberStrategyBuilderReadinessLow`/`KuberStrategyKavachReadinessLow` alerts; **7 tests** (12 vectors, extraction, overview, metrics, Prometheus/NaN). |
| **4 — Readiness/Dashboard/Details UI** | `fbb855a` | `components/readiness/builder-readiness-ui.tsx` bank summary + adjustment-trade evidence detail; readiness page per-row Builder breakdown + **Check trades** on-demand read-only evidence expansion + bank summary; dashboard compact summary + bank preview Builder score/tooltip; strategy details Builder readiness card reusing existing Kavach status/executions; `strategy-readiness` rows carry `builderReadiness`; **5 new UI tests** + row propagation test. |
| **5 — Docs/help/evidence/verification** | `3d62bdc`, `07d2ad3` (+ evidence follow-up) | Help articles updated (`kuber-alpha-readiness`, `builder-overview`, `strategy-details`) + help coverage guard; spec status updated; this report + evidence JSON; clean-checkout fixture self-containment (`DESIGN_SYSTEM_TOKENS` tracked, Kavach audit fixture self-contained, local-docs strategy suites skip with explicit warnings); full suite, tsc, preflight and clean-checkout verification. |

---

## 3. UI / API / metrics surface

- **Builder:** context panel Builder readiness card (score, 5-component breakdown, capped reason, actionable blocker buttons to Steps 1/2/3/6/7/8, runtime evidence status/detail); Step 7 inline compact readiness line; saved strategies read `getKavachAdjustmentStatus` read-only with React Query, unsaved drafts never fetch.
- **Readiness (`/readiness`):** bank Builder summary panel; each row shows handoff score + Builder score/breakdown/cap/blocker; **Check trades** expands a read-only evidence row with refresh/loading/error and honest status labels.
- **Dashboard:** compact Builder/Kavach/adjustment summary in the readiness panel; bank preview rows show `Builder X/100` with full breakdown tooltip.
- **Strategy details (`/strategies/[id]/docs`):** Builder readiness card computed from loaded strategy + existing read-only Kavach status/executions.
- **Backend overview:** `strategies[].builderReadiness` (config-only; runtime evidence UNAVAILABLE server-side) and `builderReadinessSummary` (average/min/max/byBand/kavachAverage/adjustmentAverage/runtimeEvidenceUnavailable + on-demand evidence note).
- **Metrics:** `kuber_strategy_builder_readiness_average|min|max`, `kuber_strategy_builder_readiness_capped_strategies`, `kuber_strategy_kavach_readiness_average`, `kuber_strategy_adjustment_readiness_average`, `kuber_strategy_adjustment_evidence_unavailable_total`; existing `kuber_strategy_readiness_*` unchanged.
- **Alerts:** `KuberStrategyBuilderReadinessLow` (<65 avg, 15m warning), `KuberStrategyKavachReadinessLow` (<15/25 avg, 15m warning).
- **No external calls in overview/metrics loops:** runtime adjustment-trade evidence is fetched only on demand through the existing read-only proxy.

---

## 4. Verification

### Main working tree (02 Jan 2027)
| Check | Result |
|---|---|
| Backend `tsc --noEmit` | **exit 0** |
| Backend full suite | **76 files passed / 13 skipped (89); 829 passed / 66 skipped (895)** — exit 0 |
| Backend targeted readiness suites | **7 files / 52 tests passed** (`builder-readiness`, `readiness-summary`, `monitoring-metrics-db-failure`, `ops-config`, `strategy-testing-engine`, `strategy-testing-sprint1`, `strategy-testing-r05-r06`) |
| Backend `builder-readiness.spec.ts` | **7/7** (12 shared vectors, extraction, READY override, missing/invalid/disabled plans, metrics, overview, Prometheus/NaN) |
| Frontend `tsc --noEmit` | **exit 0** |
| Frontend full suite | **60 files / 550 tests passed** — exit 0 |
| Frontend targeted readiness/UI suites | **4 files / 31 tests passed** (`readiness-builder-ui` 5, `strategy-readiness` 15, `kavach-status-audit` 6, `builder-readiness-panel` 5) |
| Frontend help/UI guards | **34/34 passed** (`help-coverage` 16, `ui-ux` 12, `ui-p1` 6) |
| `route-a:paper-preflight` | **exit 1**, `readyForPaperE2E:false`, **5 blockers + 1 warning** (unchanged fail-closed; flags OFF; contract TBD) |

### Clean-checkout verification
_Recorded after committing this closeout (see §6 / evidence JSON)._

---

## 5. Honest boundaries / not done

- Advisory only; the score never approves, activates or authorises trading and does not replace Kuber Alpha lifecycle/four-eyes/RiskBook/RMS controls.
- Runtime adjustment-trade evidence requires a reachable configured Kuber Alpha Kavach adjustment-status endpoint; unavailable/empty evidence remains explicitly **unverified/not-exercised** and caps config-only readiness at 80 (`almost_ready`).
- Backend overview/metrics are **configuration-only** (runtime evidence unavailable server-side by design, no external calls in metrics loops); runtime evidence is displayed on demand in Builder/Readiness/Strategy Details.
- No schema/migration change; no new external credentials, PAPER/live validation, flag changes, activation, orders, deployment or Kuber Alpha/Vega/TalkTrade changes.
- Existing handoff score, caps, metrics and tests remain intact; no finding closure.

---

## 6. Clean-checkout verification

Fresh git worktree at closeout HEAD `07d2ad3` (linked/copied `node_modules` only; no source edits; backend checks also verified at `3d62bdc`, unchanged by the frontend-test/doc-only follow-up commit):

| Check | Result |
|---|---|
| Backend `tsc --noEmit --incremental false` | **exit 0** |
| Backend full suite (`node node_modules/vitest/vitest.mjs run --maxWorkers=2`) | **71 passed / 16 skipped files (87); 776 passed / 83 skipped tests (859)** — exit 0 (skips: integration DB suites + local-fixture suites absent in clean checkout) |
| Backend build (`node node_modules/typescript/bin/tsc`) | **exit 0** |
| Clean preflight (no ignored local env/secrets) | **exit 1**, `readyForPaperE2E:false`, **8 blockers / 0 warnings** (fail-closed) |
| Frontend `tsc --noEmit` | **exit 0** |
| Frontend full suite (`node node_modules/vitest/vitest.mjs run --maxWorkers=2 --testTimeout=120000`) | **58 passed / 2 skipped files (60); 538 passed / 12 skipped tests (550)** — exit 0 |
| Frontend `npx next build` | **exit 0** (production build compiled; routes generated) |
| Clean-checkout fixture handling | `docs/DESIGN_SYSTEM_TOKENS.md` tracked; `kavach-status-audit` test self-contained; `master-strategies`/`all-strategies-audit` skip with explicit `[fixture]` warnings when untracked local docs strategy files are absent (main tree runs them unchanged). |

---

## 7. Safety statement

All Route A flags remain **OFF**; no PAPER/live validation, activation, orders, broker/execution path, schema, secret or external configuration changes. No fake adjustment-trade evidence or sources; Kuber Alpha remains the execution/authority and Gate 4 remains **NOT SIGNED**; live trading not authorised. Only intended files committed; concurrent/unrelated working-tree changes preserved.
