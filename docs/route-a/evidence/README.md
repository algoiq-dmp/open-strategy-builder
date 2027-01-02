# Route A Alignment — Internal Evidence Pack (Sprint 7, WP6)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment` (Route A commits `97fe263`, `23d03de`, `17c4c84`; pushed; PR #1; pre-existing/concurrent dirty tree remains uncommitted; baseline `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c`)
**Scope:** Sprints 0–6 internal code, unit/contract tests, scratch PostgreSQL migration + persistence validation, rollback drill, live flags-OFF checks and governance/readiness confirmation.
**Status:** **INTERNAL / CODE-COMPLETE ONLY.** PAPER E2E has **not** started; no external Main Kuber Alpha / Middleware / Vega / real-source calls were made. Findings remain OPEN/PARTIAL; Gate 4 is **NOT SIGNED**.

> All samples and test identifiers in this pack are local mock/test fixtures with secrets redacted. They are not live PAPER evidence and must not be presented as external integration evidence.

> **Later additions (Sprint 9B/9C, 01 Jan 2027):** `SPRINT9B_LOCAL_SIMULATOR_REHEARSAL_REPORT.md` (internal simulation only), `sprint8-preflight.json` and the Sprint 7 JSON snapshot above were produced when the repository had 25 migrations; Sprint 9B added 2 additive schema bugfix migrations (`20270105000000_route_a_signal_idempotent_replay`, `20270105000001_route_a_signal_last_error_code`) making the current total **27**. Full scratch integration now passes 13 files / 66 tests from zero with 27 migrations. No PAPER E2E or finding closure occurred.
>
> **Latest additions (AI developer completion pass, 01 Jan 2027):** `CODE_COMPLETION_REPORT_2027-01-01.md`, `CANONICAL_STRATEGY_COMPATIBILITY_MATRIX.md` (13/13 producer/static conformance tests), `GATED_HANDOFF_PACK_E1_E8.md` (deferred archive pending owner decision), stricter source-intake validation/owner binding tests, UI 13px-floor/truthful-copy guards, and clean-checkout verification at commit `a695740` (backend tsc/build exit 0, 9 targeted files/115 tests; frontend tsc exit 0, 5 targeted files/41 tests, `next build` exit 0; clean preflight fail-closed exit 1 with 8 blockers/0 warnings due to no local env). Completion-pass commits: `b2afee1`, `a695740`, plus docs/evidence commit. No new migration, no PAPER/live validation, no finding closure, no flag change; Gate 4 remains NOT SIGNED.
>
> **Review follow-up (01 Jan 2027, commits `c0c834a`, `167f2a6`):** added a **sanitized tracked default fixture** `docs/historical-failure-intelligence/kuber-alpha-error-knowledgebase.json` (LAN IPs and dev-credential string redacted; 35 entries/20 preventive checks) and committed shared fixtures `docs/contract-parity/vectors.json` + `docs/phase3/contracts/indicator-conformance-vectors.v1.json`. Local-evidence-dependent backend suites (`nifty-20-strategies`, `risk-safety-calibration`, master-strategy `rule-evaluator`/`strategy-engine-resolver` blocks, `ops-config`) now detect absent untracked local fixtures/ops assets and skip with explicit `[fixture] skipping ...` warnings; main working tree still runs them unchanged. Clean-worktree full backend suite re-verified: **70 passed / 16 skipped files (86); 769 passed / 83 skipped tests (852)**, exit 0; clean tsc/build exit 0. Documented mandatory owner-bound source binding for all source types in `SOURCE_ADAPTER_CONTRACT.md` / `SOURCE_CONNECTOR_MATRIX.md` / `GATED_HANDOFF_PACK_E1_E8.md` (E4). Local vs clean preflight blocker counts clarified: local `5 blockers + 1 warning` (contains ignored local env/secret config) vs clean `8 blockers / 0 warnings` (no local env/secrets); **both are fail-closed and neither indicates readiness**.

## Evidence index

| File | Content |
|---|---|
| `README.md` | This index, summary, flags-OFF proof and no-live confirmation |
| `COMMANDS_AND_RESULTS.md` | Exact verification commands and observed pass/fail counts (backend, frontend, targeted suites, scratch DB, readiness) |
| `MIGRATION_AND_ROLLBACK.md` | Route A migration IDs, tables/columns verified from zero on scratch DB, persistence integration result and rollback drill result |
| `REDACTED_REQUEST_RESPONSE_SAMPLES.md` | Redacted local-mock samples for S6 push, Route A signal/status/ack, signed callback, source intake, mapping/correlation examples and error catalogue |
| `route-a-evidence.json` | Machine-readable summary of counts, proofs, migration IDs, finding status and external blockers (Sprint 7 snapshot) |
| `sprint8-preflight.json` | Actual refreshed entry-gate preflight output (01 Jan 2027 post Kuber-response alignment): `readyForPaperE2E:false`, **5 blockers + 1 warning** (`ROUTE_A_RETURN_CALLBACK_SECRET_SHARED`), no external calls/flags changed by the script (`noExternalCallsMade` refers to the local-only script; separate manual read-only local Gateway probes are documented in `SPRINT8_ENTRY_GATE_PREFLIGHT.md` §2), Gate 4 NOT SIGNED — PAPER E2E not executed |
| `post-alignment-verification.json` | Machine-readable post Kuber-response alignment + completion-pass verification (numeric token, 404 handling, return-event subset, callback secret fallback, canonical matrix 13/13, source intake 16/16, canonical push 24/24, UI guards 12/12; preflight 5 blockers + 1 warning; E1–E8 pending; flags OFF) — internal/mock only, no PAPER evidence |
| `../KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md` + `../CONTRACT_V1_GAPS.md` + `../BUGFIX_AND_HARDENING_2027-01-01.md` + `../PRODUCTION_ACTIVATION_CLASSIFICATION_2027-01-01.md` + `../STRATEGY_FACTORY_FINAL_INTEGRATION_READINESS_REPORT.md` + `../PRODUCTION_DEPLOYMENT_READINESS_CHECKLIST.md` + `../SOURCE_ADAPTER_CONTRACT.md` + `../CANONICAL_STRATEGY_COMPATIBILITY_MATRIX.md` + `../GATED_HANDOFF_PACK_E1_E8.md` + `../CODE_COMPLETION_REPORT_2027-01-01.md` | SF response to Kuber Alpha, contract gap/E1–E8 tracker, bug-fix/hardening record, activation classification, final integration readiness report, production deployment checklist, source adapter contract, canonical compatibility matrix, deferred gated handoff pack, completion-pass report |

## 1. Internal verification summary

| Area | Result |
|---|---|
| Backend `tsc --noEmit` / `npm run build` | exit 0 |
| Backend full unit/contract suite | **75 files passed / 13 skipped (88); 822 passed / 66 skipped (888)** (latest completion pass 01 Jan 2027; earlier final-integration pass 74/13, 808/66; post-alignment run 71/13, 787/66; Sprint 7 snapshot 69/12, 777/65) |
| Route A targeted suites | **102/102 passed** (latest completion pass) — canonical push 24, signal producer 18, signal dispatch 16, source intake 16, return flow 13, security/architecture guard 11, contract matrix 3, operational dashboard 1 |
| Canonical strategy compatibility matrix | **13/13 passed** (`canonical-strategy-matrix.spec.ts`; producer/static conformance across single-leg, multi-leg, ratio, condor/fly/butterfly, straddle/strangle, calendar/diagonal, dynamic strikes, conditional entry/exit, adjustment gap, parallel, dynamic parameters, versioning/hash, customer-wise isolation) |
| Route A scratch PostgreSQL persistence integration | **2/2 passed** on scratch DB migrated from zero (25 migrations) |
| Frontend `tsc --noEmit` | exit 0 (post-fix; concurrent missing-comma syntax error in strategy-factory page fixed) |
| Frontend full suite | **57 files passed; 510 passed** (latest completion pass 01 Jan 2027 incl. UI guard + truthful marketing/FAQ copy checks; earlier final-integration pass 57/508; post-alignment run 54/488; Sprint 7 snapshot 53/482) |
| Help coverage test | **16/16 passed** |
| Help PDF | 52 articles / 11 categories / 305 sections / 56 pages (served HTTP 200 `application/pdf`) |
| Scratch PostgreSQL migration | 25/25 migrations applied from zero; all 5 `RouteA*` tables + 4 feedback columns present |
| Rollback drill (scratch) | Route A tables/columns removed; 0 `RouteA*` tables remain; legacy `Strategy`, `IdempotencyRecord`, `StrategySyncOutbox` preserved; migration history unchanged |
| `npm run verify:readiness` | **14/14 passed** (exit 0) |
| Live flags-OFF / governance checks | see §2–§3 below |
| Production/live actions | none; Gate 4 NOT SIGNED; no activation, deployment or order placed |

## 2. Flags-OFF live proof (local API after restart)

Source: authenticated read-only checks against `http://localhost:8031/api` (no secrets printed or stored):

- `GET /api/route-a/health` → **200**, `status: "DISABLED"`, `flagsEnabledCount: 0`, `configurationErrors: []`, `blockers: ["ROUTE_A_FLAGS_DISABLED: all Route A feature flags are OFF"]`, flags `{canonicalPush:false, signalFeed:false, sourceIntake:false, returnCallback:false, reconciliation:false}`, `hasServiceSecret: true` (boolean only), `hasReturnCallbackSecret: false`.
- `GET /api/route-a/status` → **200**, `healthStatus: "DISABLED"`, same flags all false, mappings 0, canonical summary all 0, `routeA.signals/returns/sourceEvents` summaries all 0, `reconciliation {enabled:false, candidates:0}`, blockers flags-disabled.
- Secret leak check: response bodies do not contain configured `KUBER_ALPHA_SERVICE_SECRET` value (`secretLeak? false`).
- `POST /api/integration/kuber-alpha/route-a/return-events` with flags OFF → **503 `ROUTE_A_RETURN_CALLBACK_DISABLED`** (nothing stored).
- `POST /api/route-a/returns/reconcile` with flags OFF → **503 `ROUTE_A_RECONCILIATION_DISABLED`**.
- Unauthenticated `GET /api/route-a/health`, `/api/route-a/status`, `/api/route-a/return-events` → **401**.
- Live `GET /api/strategies` → 200, **27** strategies, status counts `READY: 27`; no ACTIVE strategies.

## 3. No-live / no-production / governance confirmation

- No external network calls were made to Main Kuber Alpha, Middleware, Vega, broker or real input-source providers during Sprints 0–7. Contract tests use local mock HTTP servers or in-memory fakes only.
- No production deployment; local PM2 dev API restart only (flags OFF). `ROUTE_A_*` flags all default OFF and require `ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, non-production and valid Main Kuber Alpha service-auth configuration to enable (startup fails fast otherwise).
- Read-only DB state check (`kuber_alpha`): `Strategy` 27 rows, all `READY`; `StrategyReleaseApproval` rows: 27 `LIVE_APPROVED` + 81 historical `BLOCKED` (unchanged governance history); Route A tables counts `0/0/0/0/0`; completed migrations 25.
- `npm run verify:readiness` → `passed: true` (14 checks), 27 imported links intact; no strategy activation, instance, order or position created.
- UI read-only proof (Sprint 6): Playwright authenticated `/readiness` check showed the Route A panel with flags OFF, blockers and exactly **1** button (`Refresh Route A status`); `/external-sources` rendered the Route A column. No trading controls exist.
- Architecture guard (Sprint 6 spec): backend `route-a` module only references allowed Main Kuber Alpha S6/Route A/callback paths and imports no execution/Vega/broker modules; frontend Route A files are GET-only and contain no order/execution actions.
- Gate 4 remains **NOT SIGNED**; live trading remains NOT AUTHORISED.

## 4. Finding status (honest, pre-PAPER)

| Finding | Status after Sprints 0–7 | Code/test evidence | Still required for closure |
|---|---|---|---|
| SF-01 | **OPEN / PARTIAL** | Source Route A binding, signed webhook/poll intake, sanitized source-event ledger + replay, Aalap/HTTP adapter wiring, labelled PAPER test source, connector matrix UI/labels, 14 intake tests + 18 producer tests + migration/persistence checks | Real source connectors/credentials/PAPER evidence (Aalap credentials + handshake; Stock Options, Spread Watch, Delta Screener owner contracts/credentials). Test source does not close SF-01 |
| SF-02 | **PARTIAL** | Strict signal contract v1.0-RC1, fail-closed eligibility, producer/outbox, signed dispatch client/worker, all RC1 outcomes + unknown status resolution + retry/reconcile, mock Main contract matrix | PAPER E2E: SF signal request accepted/verified by Main Kuber Alpha Route A PAPER |
| SF-03 | **OPEN** | SF-side Route A signal/return/status/test contracts implemented locally; no direct execution path | Full PAPER chain through Main → Middleware Rulebook/Risk → Vega → return flow |
| SF-04 | **PARTIAL** | S6 canonical push client/outbox/mapping/approval gate, signed status refresh + reconcile, strict payload, mock contract tests | PAPER S6 push + `STR-` mapping/status reconciliation verified against real Main Kuber Alpha; legacy/27-definition reconciliation |
| ADM-03 / MKA-03 | **PARTIAL contribution only** | Explicit `externalStrategyId`/`ownerSubLogin`/`sourceId`/`canonicalStrategyId` mapping persisted; no auto-assert identity; legacy sync untouched | Canonical mapping consistency confirmed with Kuber-led identity registry |
| RET-02 | **OPEN / PARTIAL** | Signed return callback, nonce replay protection, sanitized event ledger, eventId dedupe, sequence STALE/GAP, dead-letter mismatch, read-only feedback, reconciliation, raw-body exactness + all 10 event types tested; persistence integration on scratch DB | Route A return events consumed/verified in real PAPER E2E |
| Stage 2 boundary | **Preserved** | Architecture guard; no order/Vega/broker/execution path or trading UI added in SF | Remains preserved through PAPER and beyond |

## 5. External blockers (all still OPEN)

| ID | Input needed | Status |
|---|---|---|
| E1 | PAPER S6 push enablement `StrategyFactory:PushEnabled=true`, PO-9 service principal/secret, test `ownerSubLogin`/`sourceId` | OPEN — flags OFF; local mock S6 only |
| E2 | Main Kuber Alpha Route A RC1 endpoints (`POST /api/v2/route-a/signals`, `GET .../status`) + PAPER base URL | **PENDING PAPER DEPLOY** — Kuber code implemented (`Ka2RouteAController`/`Ka2RouteASignalService`, tests 6/6) but not deployed/restarted; PAPER base URL/TLS/flags pending; local mock only in SF |
| E3 | Owner/Sub Login & source mapping rules; `externalStrategyId` convention; mapping of 27 strategies/definitions | OPEN — no auto-map, mapping table explicit |
| E4 | Source-owner APIs/credentials/contracts (Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners) | OPEN — Aalap CONFIG_ONLY; others BLOCKED_OWNER |
| E5 | PAPER test strategies / expected Rulebook/Risk outcomes / source event examples | OPEN — existing 27 candidates pending selection |
| E6 | Formal RC1 acceptance/`PAPER_APPROVED` + contract change sign-off | OPEN — `ROUTE_A_CONTRACT_STATUS=TBD`; code never self-sets SIGNED |
| E7 | Callback secret/key choice, callback network allowlist, reconciliation expectations | OPEN — local signed simulator only |
| E8 | Kuber identity/Vega mapping confirmation (explicit operator allocation; PAPER mapping) | OPEN — no mapping asserted in PAPER |

Sprint 8 is blocked **only** by these external inputs and written PAPER sign-off. No finding is marked closed on code/unit/scratch-DB evidence alone.
