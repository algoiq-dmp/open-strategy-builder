# Strategy Factory Route A Alignment — Completion Report (Draft, Internal Verification)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment` (commits `97fe263`, `23d03de`, `17c4c84`; branch pushed; PR #1; baseline `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c`)
**Prompt / contract:** `STRATEGY_FACTORY_AI_DEVELOPER_IMPLEMENTATION_PROMPT_ROUTE_A_MIDDLEWARE.md` v1.0; Route A chain Input Sources → **Strategy Factory** → Main Kuber Alpha → common Middleware (Rulebook + Risk/RMS) → Vega → return flow.
**Report status:** **DRAFT — INTERNAL CODE-COMPLETE; PAPER E2E NOT STARTED; FINDINGS NOT CLOSED; GATE 4 NOT SIGNED.**

> **Post-audit activation/completion pass (01 Jan 2027):** bug-fix/hardening fixes + admin/trader Route A mapping & canonical deployment operator panel added; classification of READY/ACTIVATE/FIX REQUIRED/DEVELOPMENT REQUIRED/AUTHORIZATION REQUIRED/NOT APPLICABLE in `PRODUCTION_ACTIVATION_CLASSIFICATION_2027-01-01.md`. All flags remain OFF; no PAPER/live calls; no finding closed; Gate 4 NOT SIGNED.
>
> **Post-response alignment update (01 Jan 2027):** Kuber Alpha has implemented its Route A endpoints in code (`Ka2RouteAController`/`Ka2RouteASignalService`, tests `RouteASignalTests` 6/6; **not deployed/restarted**, PAPER flags OFF) and issued its E1–E8 response. SF alignment is recorded in `KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md` and `CONTRACT_V1_GAPS.md`: numeric-only `signal.token` (also enforced at source intake), HTTP 404 `SIGNAL_NOT_FOUND` handling confirmed, current Kuber return-event subset (`SIGNAL_REJECTED` + `ORDER_*`; no `SIGNAL_ACCEPTED`/`TRADE`/`POSITION` required), callback secret dedicated/fallback policy. Current repo total is **27 migrations** (Route A 4 core + 2 Sprint 9B additive bugfix migrations; see `evidence/MIGRATION_AND_ROLLBACK.md` §5). Latest Route A targeted run after the subsequent bug-fix/hardening and operator-panel pass: **7 files / 98 tests passed** (initial alignment 91; bug-fix 95); preflight remains **exit 1** with **5 blockers + 1 warning**; E1–E8 all still pending/blocked; no finding closed. Bug-fix details: `BUGFIX_AND_HARDENING_2027-01-01.md`.

---

## 1. Executive summary

Sprints 0–7 of the approved Route A sprint plan are delivered internally:

- Strategy Factory implements its Route A segment only: source Route A binding/intake, strict signal contract/eligibility/producer/outbox, signed dispatch to **Main Kuber Alpha Route A paths only**, S6 canonical strategy push, signed return-event consumer with read-only feedback, reconciliation, read-only status/health APIs and read-only status UI/help plus an admin/trader **Route A mapping & canonical deployment** operator panel (mapping save + flag-gated S6 push/reconcile actions only; no activation/order/execution controls).
- All Route A feature flags default **OFF** and require `ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, non-production and valid Main Kuber Alpha service-auth configuration (startup fails fast otherwise).
- **No** execution/order/Vega/broker path or trading UI exists in Strategy Factory. Architecture guard tests enforce this.
- Internal verification is green: backend full suite **777 passed / 65 skipped** (Sprint 7 snapshot; latest post-fix run **805 passed / 66 skipped / 871** including concurrent tests), frontend **482 passed** (latest run **56 files / 506 passed** incl. operator-panel/concurrent work), Route A targeted suites **98/98** (post bug-fix hardening), scratch PostgreSQL from zero (**25 migrations at Sprint 7; current total 27 after Sprint 9B additive bugfix migrations**) + Route A persistence integration **2/2**, rollback drill clean, live flags-OFF checks clean, `verify:readiness` **14/14**.
- **No external PAPER evidence exists yet.** Kuber Alpha implemented Route A endpoints in code (`Ka2RouteAController`/`Ka2RouteASignalService`, `RouteASignalTests` 6/6) but they are **not deployed/restarted**; PAPER S6 enablement/PO-9, real source credentials/contracts, owner/source mapping confirmation and RC1 sign-off are not supplied. Sprint 8 is blocked only by those external inputs.
- Findings SF-01, SF-02, SF-03, SF-04, ADM-03/MKA-03, RET-02 remain **OPEN/PARTIAL** as detailed in §8. No finding is closed on documents/unit/scratch tests alone.
- Gate 4 remains **NOT SIGNED**; live trading remains NOT AUTHORISED; 27 strategies remain `READY` with 0 ACTIVE/orders/activation.

---

## 2. Boundary and safety preserved

| Rule | Status | Evidence |
|---|---|---|
| SF sends only to Main Kuber Alpha S6/Route A/callback paths | Enforced | Architecture guard (`route-a-security-guard.spec.ts`): only `/api/v2/strategy-factory/`, `/api/v2/route-a/signals`, `/api/integration/kuber-alpha/route-a/return-events`, own `/api/route-a/` |
| No direct Middleware/Vega/broker/order path | Enforced | No execution/vega/broker imports, no order/strategy-action/messaging paths, no `EXECUTION_TRANSPORT`/Vega credential envs in `route-a`; frontend GET-only/no trading controls |
| No activation/deployment/orders by Strategy Factory | Enforced | Store/return feedback only updates read-only signal/feedback fields; no activation/order APIs; `verify:readiness` unchanged; 0 ACTIVE |
| PAPER-only, flags OFF default, production refusal | Enforced | `route-a.config.ts` startup validation; `main.ts` fail-fast; all flags false live; `.env.example` placeholders |
| Secrets never in status/errors/evidence | Enforced | `hasServiceSecret`/`hasReturnCallbackSecret` booleans only; sanitized base URL; sanitized payloads (broadened secret/credential key stripping); live secret-leak check false |
| Signed inbound return callback | Enforced | Raw-body HMAC over frozen path, `X-Service-Id: kuber-alpha`, timestamp tolerance, single-use nonce, header consistency; 401/503 cases tested |
| Stage 2 no-trading boundary | Preserved | Read-only status UI/columns + admin/trader mapping & canonical S6 push operator panel only; no strategy activation/order/position/execution controls; flags/RBAC/audit enforced; architecture guard checks frontend API paths remain under `/route-a/` only |

---

## 3. Delivered by sprint / work package

| Sprint / WP | Delivered | Key files / artefacts |
|---|---|---|
| **Sprint 0 / WP0** (planning/baseline docs) | Full code audit RA-A01…RA-A12, 9-sprint plan mapped to WP0–WP6, external blocker register, connector matrix seed, baseline branch | `ROUTE_A_CODE_AUDIT_2027-01-01.md`, `ROUTE_A_SPRINT_PLAN_2027-01-01.md`, `SOURCE_CONNECTOR_MATRIX.md`, `SPRINT1..6` reports, manifest/decisions |
| **Sprint 1 / WP1** Canonical push (S6) | Shared service-auth signer; config/flags/prod refusal/PAPER guard; additive migration `20270101000000_route_a_canonical_push`; S6 client/outbox/mapping/approval gate/hooks; signed status refresh/reconcile; ops endpoints | `common/service-auth/service-auth.ts`; `route-a.config.ts`, `route-a-approval.ts`, `route-a-canonical-push.service.ts`, `route-a.controller.ts`, `route-a.module.ts`; 19 tests |
| **Sprint 2 / WP2a** Signal contract & producer | Strict signal contract v1.0-RC1 (64 KB, forbidden/unknown fields, IDs/owner/token validation); fail-closed eligibility gate; producer from source/evaluation/PAPER-labelled test source; additive migration `20270102000000_route_a_signal_outbox` | `route-a-signal.contract.ts`, `route-a-signal-eligibility.service.ts`, `route-a-signal-producer.service.ts`, `route-a-signal.controller.ts`; 18 tests |
| **Sprint 3 / WP2b** Signal client & dispatch | Signed `POST /api/v2/route-a/signals` + `GET status` client (timeout, no unsafe retries, no JWT fallback); outbox worker, outcome matrix, unknown → status query, retry/reconcile, ops endpoints | `route-a-signal.client.ts`, `route-a-signal-dispatch.service.ts`; 14 tests |
| **Sprint 4 / WP3** Source intake & connector matrix | Non-secret source Route A binding (`GET/PUT /api/external-sources/:id/route-a`); signed provider webhook (`POST /api/external-sources/:id/webhook`); poller; source-event ledger + replay; Aalap/HTTP adapter wiring; additive migration `20270103000000_route_a_source_events` | `external-source/route-a-binding.ts`, `provider-settings.ts`, `external-source.service.ts`; `route-a-source-intake.service.ts`, `route-a-source-webhook.controller.ts`, `route-a-source-ops.controller.ts`; `SOURCE_CONNECTOR_MATRIX.md`; 14 tests |
| **Sprint 5 / WP4** Return flow & reconciliation | Return-event contract (10 event types); signed public callback `POST /api/integration/kuber-alpha/route-a/return-events`; raw body, service id, timestamp, single-use nonce; additive migration `20270104000000_route_a_return_flow` (`RouteAReturnEvent` + outbox feedback columns); eventId dedupe, sanitized ledger, STALE/GAP, unknown/mismatch dead-letter, read-only feedback; read APIs; reconciliation worker/endpoints | `route-a-return.contract.ts`, `route-a-return.service.ts`, `route-a-return-callback.controller.ts`, `route-a-return-ops.controller.ts`; 11 tests |
| **Sprint 6 / WP5** Security/ops hardening + read-only UI/help | Contract status validation, sanitized base URL, `buildRouteAHealthReport`, `main.ts` startup fail-fast, `GET /api/route-a/health`, extended status `routeA` summaries; callback throttle/CSRF metadata tests; backend+frontend architecture guard; read-only `/readiness` Route A panel; `/external-sources` Route A column + detail binding/connector-matrix card; help content + PDF regenerated; runbook/rollback | `route-a.config.ts`, `route-a.controller.ts`, `route-a-canonical-push.service.ts`; `frontend/src/api/route-a.ts`, `lib/route-a.ts`, `components/route-a/route-a-status-panel.tsx`; readiness/external-source pages; help files; `ROUTE_A_RUNBOOK_AND_ROLLBACK.md`; 11 + 6 tests |
| **Sprint 7 / WP6 (internal)** Verification & evidence | Contract-matrix spec (raw-body exactness, all 10 event types, sequence scope/dedupe), real-PostgreSQL persistence integration spec, scratch migration + rollback drill, evidence pack, this completion draft; sanitizer key-pattern hardening | `route-a-contract-matrix.spec.ts`, `route-a-persistence.integration.spec.ts`; `docs/route-a/evidence/*`; this report |
| **Sprint 8 / WP6 (PAPER)** | **NOT STARTED** — external-gated | Preconditions E1–E8 (§9); no PAPER calls made |

---

## 4. Data model and migrations

All additive; no destructive change to legacy tables. Total repo migrations: **27** at current HEAD (25 at Sprint 7 plus 2 additive Sprint 9B bugfix migrations: `20270105000000_route_a_signal_idempotent_replay`, `20270105000001_route_a_signal_last_error_code`; local dev applied and scratch from-zero verified at 27 migrations per `evidence/MIGRATION_AND_ROLLBACK.md` §5).

| Migration | Tables / changes |
|---|---|
| `20270101000000_route_a_canonical_push` | `RouteAStrategyMapping`, `RouteACanonicalPushOutbox` |
| `20270102000000_route_a_signal_outbox` | `RouteASignalOutbox` |
| `20270103000000_route_a_source_events` | `RouteASourceEvent` |
| `20270104000000_route_a_return_flow` | `RouteAReturnEvent`; additive `RouteASignalOutbox` columns `lastReturnSequence`, `latestReturnStatus`, `latestReturnAt`, `returnFeedback` |
| `20270105000000_route_a_signal_idempotent_replay` | Additive `RouteASignalOutbox.idempotentReplay` boolean default false (Sprint 9B) |
| `20270105000001_route_a_signal_last_error_code` | Additive `RouteASignalOutbox.lastErrorCode`, `RouteAStrategyMapping.lastErrorCode` (Sprint 9B) |

Replay nonces reuse existing `IdempotencyRecord` (scope `route-a-return-nonce`). Legacy `StrategySyncOutbox`/`StrategyImportLink` untouched. Rollback drill on scratch removed all Route A tables/columns while preserving legacy tables; flags-OFF/code-revert is the primary rollback (see `ROUTE_A_RUNBOOK_AND_ROLLBACK.md`).

---

## 5. API surface delivered (Strategy Factory)

**Public signed provider webhook:** `POST /api/external-sources/:id/webhook` (per-source vault secret, HMAC/SHARED_SECRET, dedicated webhook throttle bucket).

**Public signed return callback:** `POST /api/integration/kuber-alpha/route-a/return-events` (`X-Service-Id: kuber-alpha`, raw-body HMAC, timestamp tolerance, single-use nonce, dedicated webhook throttle bucket, no cookie/JWT/CSRF requirement).

**JWT read endpoints (admin/trader/analyst):**
- `GET /api/route-a/health` — safe readiness/health report (no secrets).
- `GET /api/route-a/status`, `GET /api/route-a/mappings`, `GET /api/route-a/canonical-push/status`, `GET /api/route-a/canonical-push/remote-health`.
- `GET /api/route-a/signals`, `GET /api/route-a/signals/:id`.
- `GET /api/route-a/source-events`, `GET /api/external-sources/:id/route-a`.
- `GET /api/route-a/return-events`, `GET /api/route-a/return-events/:id`.

**JWT write/ops endpoints (admin/trader, audited where marked):**
- `PUT /api/route-a/strategies/:strategyId/mapping`
- `POST /api/route-a/canonical-push/strategies/:strategyId/enqueue`, `POST /api/route-a/canonical-push/process`, `POST /api/route-a/canonical-push/:outboxId/retry`, `POST /api/route-a/canonical-push/strategies/:strategyId/refresh-status`, `POST /api/route-a/canonical-push/reconcile`
- `POST /api/route-a/signals/enqueue`, `POST /api/route-a/test-source/events`, `POST /api/route-a/signals/process`, `POST /api/route-a/signals/:id/retry`, `POST /api/route-a/signals/reconcile`, `POST /api/route-a/signals/:id/reconcile`
- `POST /api/route-a/sources/:sourceId/poll`, `POST /api/route-a/sources/poll-all`, `POST /api/route-a/source-events/:id/replay`
- `POST /api/route-a/returns/reconcile`

All action endpoints fail closed with **503 `ROUTE_A_*_DISABLED`** when the corresponding flag is OFF.

**UI:** `/readiness` → **Route A mapping & canonical deployment** operator panel (admin/trader: save explicit mapping, flag-gated S6 enqueue/process/retry/refresh/reconcile; no activation/order/execution controls) + **Route A alignment (read-only)** status panel; `/external-sources` → Route A column; `/external-sources/[id]` → **Route A binding & connector matrix (read-only)** card. See `PRODUCTION_ACTIVATION_CLASSIFICATION_2027-01-01.md`.

---

## 6. Internal verification & evidence

Full detail: `docs/route-a/evidence/` (`README.md`, `COMMANDS_AND_RESULTS.md`, `MIGRATION_AND_ROLLBACK.md`, `REDACTED_REQUEST_RESPONSE_SAMPLES.md`, `route-a-evidence.json`).

| Check | Result |
|---|---|
| Backend `tsc --noEmit` / `npm run build` | exit 0 |
| Backend full suite | **69 files passed / 12 skipped (81); 777 passed / 65 skipped (842)** |
| Route A targeted suites | **91/91** (Sprint 1 19, Sprint 2 18, Sprint 3 14, Sprint 4 14, Sprint 5 12 post-alignment, Sprint 6 11, Sprint 7 contract matrix 3) |
| Scratch PostgreSQL `migrate deploy` from zero | **25/25** at Sprint 7 snapshot; **27/27 current** per `evidence/MIGRATION_AND_ROLLBACK.md` §5 (13 integration files / 66 tests passed on scratch with 27 migrations in Sprint 9B) |
| Scratch persistence integration (`route-a-persistence.integration.spec.ts`) | **2/2 passed** (sanitized DEAD_LETTER persistence, eventId dedupe, DB nonce replay, source event uniqueness, return groupBy) |
| Scratch rollback drill | 0 `RouteA*` tables remain; legacy `Strategy`/`IdempotencyRecord`/`StrategySyncOutbox` preserved; exit 0 |
| Frontend `tsc --noEmit` | exit 0 |
| Frontend full suite | **53 files; 482 passed** |
| Help coverage / PDF | 16/16; 52 articles, 11 categories, 305 sections, 56 pages; served 200 `application/pdf` |
| Live flags-OFF proof | health/status 200 DISABLED, all flags false, 0 mappings/signals/returns/source events, no secret leak; callback/reconcile 503; unauth 401 |
| Live UI proof (Playwright, Sprint 6) | Route A panel visible with exactly 1 Refresh button; external-sources Route A column rendered |
| Governance | 27 strategies all `READY`; 0 ACTIVE; Route A tables 0 rows; `verify:readiness` **14/14 passed**; Gate 4 NOT SIGNED |

**Contract matrices covered by local mocks:**
- **S6 push matrix** (`route-a-canonical-push.spec.ts`): signer vectors/legacy compatibility, payload root keys/hashes, POST new / PUT version update / replay, ACK ACCEPTED/PENDING/REJECTED, 401/403/409/422 permanent, 429/5xx retryable, mapping immutability, approval gate, signed status GET with query excluded, remote health, secret redaction.
- **Route A Main outcome matrix** (`route-a-signal-dispatch.spec.ts`): 202 ACCEPTED/PENDING, 200 replay, 400/401/403/409/422 REJECTED, 429/500 retry/backoff/dead-letter, 503/timeout UNKNOWN → status query → ACCEPTED or requeue with same signalId/key, 404 status mismatch under reconcile, manual retry same key, timeout.
- **Source intake/test-source matrix** (`route-a-source-intake.spec.ts`, `route-a-signal-producer.spec.ts`): non-secret binding validation/update, SHARED_SECRET and HMAC webhook auth/rejection, IP allowlist, Aalap split/emit/hold, generic HTTP poll, Aalap closed-call EXIT held honestly, poll-all filter, sanitized payload, labelled test source allowlist/testOnly.
- **Return callback/reconciliation matrix** (`route-a-return-flow.spec.ts`, `route-a-contract-matrix.spec.ts`, `route-a-persistence.integration.spec.ts`): raw-body exactness, valid/invalid/missing/expired/tampered/replay signatures, eventId duplicate, STALE out-of-order, GAP, unknown signal/mismatch dead-letter, all 10 event types read-only apply, per-order sequence scoping, reconcile gating/mismatch, real PostgreSQL persistence/nonce/dedupe.

---

## 7. Live state confirmation (no unintended change)

- Local dev `kuber_alpha`: `Strategy` **27 rows, all `READY`**; no ACTIVE; `StrategyReleaseApproval` rows unchanged (27 `LIVE_APPROVED`, 81 historical `BLOCKED`); Route A tables **0/0/0/0/0**; completed migrations 25.
- Live API: `/api/route-a/health` 200 `DISABLED`, flags all false; `/api/route-a/status` 200 flags false/empty; callback 503; reconcile 503; unauthenticated Route A reads 401; no secret values returned.
- `npm run verify:readiness` exit 0 (`passed: true`, 14 checks); legacy import links 27 intact.
- No activation, deployment, order, position or external PAPER call occurred. No production deployment. Gate 4 **NOT SIGNED**.

---

## 8. Finding closure status (honest, pre-PAPER)

| Finding | Status now | Evidence delivered (code/tests only) | Still required for closure |
|---|---|---|---|
| **SF-01** | **OPEN / PARTIAL** | Source Route A binding, signed webhook+poll intake, source-event ledger/replay, Aalap/HTTP adapter wiring, labelled test source, connector matrix UI/labels, 14 intake + 18 producer tests, migration/persistence | Real source connectors/credentials/PAPER evidence: Aalap credentials + PAPER webhook handshake + owner sign-off; Stock Options, Spread Watch, Delta Screener owner APIs/contracts/credentials/execution fields. Test/manual source does not close SF-01 |
| **SF-02** | **PARTIAL** | Strict signal contract, eligibility gate, producer/outbox, signed client/worker, full outcome matrix vs mock Main server, unknown status resolution, retry/reconcile | PAPER E2E: SF signal request accepted/verified by Main Kuber Alpha Route A PAPER endpoint |
| **SF-03** | **OPEN** | SF-side contracts/status/reconciliation and architecture boundary; no execution path | Full PAPER chain through Main Kuber Alpha → common Middleware Rulebook/Risk → Vega → return flow |
| **SF-04** | **PARTIAL** | S6 push client/outbox/mapping/approval gate, strict payload, signed status refresh/reconcile, mock S6 tests | PAPER S6 push + `STR-` mapping/status reconciliation against real Main Kuber Alpha; legacy/27-definition reconciliation |
| **ADM-03 / MKA-03** | **PARTIAL contribution only** | Explicit persisted mapping (`externalStrategyId`/`ownerSubLogin`/`sourceId`/`canonicalStrategyId`/versions); no auto-assert identity; legacy untouched | Canonical mapping consistency confirmed with Kuber-led identity registry (Kuber-led) |
| **RET-02** | **OPEN / PARTIAL** | Signed return callback, nonce replay protection, sanitized ledger, eventId dedupe, STALE/GAP, dead-letter mismatch, read-only feedback, reconciliation, raw-body exactness, all 10 event types, PostgreSQL persistence | Route A return events consumed/verified in real PAPER E2E |
| **Stage 2 boundary** | **Preserved** | Architecture guard backend+frontend; read-only Route A UI; no trading controls | Continue to preserve in Sprint 8 |

---

## 9. External blockers (Sprint 8 entry gate — all OPEN)

| ID | Required input | Current state / fallback |
|---|---|---|
| **E1** | PAPER S6 `StrategyFactory:PushEnabled=true`, PO-9 service principal/secret, test `ownerSubLogin`, test `sourceId`, health/status verification | Not supplied; flags OFF; local mock S6 only |
| **E2** | Main Kuber Alpha Route A RC1 endpoints (`POST /api/v2/route-a/signals`, `GET .../status`) and PAPER base URL | **Implemented in Kuber Alpha code** (`Ka2RouteAController`/`Ka2RouteASignalService`, `RouteASignalTests` 6/6) but **not deployed/restarted**; PAPER base URL/TLS/approved flags pending; SF flags OFF; local mock Route A only |
| **E3** | Owner/Sub Login & source mapping rules; `externalStrategyId` convention confirmation; mapping of 27 strategies/definitions | Not supplied; mapping table explicit, no auto-map |
| **E4** | Source-owner APIs/credentials/contracts (Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners) | Aalap `CONFIG_ONLY`; others `BLOCKED_OWNER`; labelled PAPER test source only |
| **E5** | PAPER test strategies / expected Rulebook & Risk outcomes / source event examples | Not supplied; existing 27 strategies as candidates pending owner selection |
| **E6** | Formal RC1 acceptance / `PAPER_APPROVED` + contract change sign-off | Not supplied; `ROUTE_A_CONTRACT_STATUS=TBD`; code never self-sets SIGNED |
| **E7** | Callback secret/key choice, callback network allowlist, reconciliation expectations | Not supplied; local signed simulator only |
| **E8** | Kuber identity/Vega mapping confirmation (explicit operator allocation; PAPER mapping) | Not supplied; no PAPER mapping asserted |

Sprint 8 requires written PAPER sign-off and these inputs; until then flags remain OFF and no PAPER evidence is claimed.

---

## 10. Sprint 8 entry checklist & PAPER E2E plan (not started — entry gate preflight BLOCKED)

> **Preflight 01 Jan 2027 (refreshed post Kuber response):** `npm run route-a:paper-preflight` exit 1 (`readyForPaperE2E:false`) with **5 blockers** (flags all OFF, contract TBD, allowlist empty, source IDs empty, PAPER sign-off missing) + **1 warning** (`ROUTE_A_RETURN_CALLBACK_SECRET_SHARED`: shared service-secret fallback configured; dedicated callback secret recommended). Earlier local Kuber Gateway `/api/health` 200 but signed S6 health with configured SF credential returned **401 UNAUTHORIZED** (credential/principal mismatch); Kuber response now confirms Route A endpoints are implemented in code (`Ka2RouteAController`/`Ka2RouteASignalService`) but **not deployed/restarted**. **No PAPER E2E was executed.** See `SPRINT8_ENTRY_GATE_PREFLIGHT.md`, `CONTRACT_V1_GAPS.md`, `KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md`, and `PAPER_E2E_RUNBOOK.md`.

1. Obtain E1–E8 inputs and written PAPER sign-off; confirm callback secret/network allowlist and owner/source/strategy mapping (`externalStrategyId` ↔ `STR-...`).
2. Enable flags **only** in PAPER test environment/allowlist (`ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, non-production): canonical push, signal feed, source intake, return callback, reconciliation as applicable; dedicated callback secret; least-privilege service principal.
3. Positive path: real/labelled PAPER source event → SF intake/evaluation/eligibility → outbox → signed `POST /api/v2/route-a/signals` → Main Kuber Alpha → Middleware Rulebook/Risk → Vega PAPER → signed return callback + status reconciliation → SF read-only feedback (verify correlation IDs, mapping, feedback).
4. Failure drills: unapproved/unmapped/inactive strategy, invalid owner/source, idempotency conflict, Main/Middleware timeout/503, downstream Rulebook/Risk reject, callback duplicate/replay/gap, no direct fallback; capture correlation IDs.
5. Evidence: save redacted PAPER samples, canonical mappings, callback/reconciliation evidence, per-source status/blockers, no-live/no-production confirmation under `docs/route-a/evidence/`; update finding status only against closure requirements; issue final completion report + sign-off request.
6. Exit: PAPER E2E evidence accepted; findings updated honestly; production/live/Gate 4 untouched.

---

## 11. Honest gaps / what this report does not claim

- No PAPER or live integration with Main Kuber Alpha, Middleware, Rulebook/Risk, Vega or real input-source providers has been executed; all contract evidence is local mocks/fakes/scratch PostgreSQL.
- No finding is closed; SF-01/SF-03 are OPEN, SF-02/SF-04/RET-02 are PARTIAL, ADM-03/MKA-03 contribution only.
- Approval mapping to S6 (`PAPER_APPROVED`/`LIVE_APPROVED` → `APPROVED`, `BLOCKED` → `REJECTED`, else `PENDING`) and `definitionSha256` scope remain to be confirmed with the Kuber owner during RC1 sign-off.
- Reconciliation is signed status polling only (no push/mismatch persistence table); return-event GAP entries are flagged and left for reconciliation/ops rather than auto-created/synthesized.
- Source adapter coverage remains config-only/blocked-owner until real credentials/contracts are supplied; test source is not a real connector.
- Route A changes committed on `feature/route-a-alignment` (`97fe263` backend, `23d03de` frontend, `17c4c84` docs/evidence), branch pushed and PR #1 opened; pre-existing/concurrent dirty paths remain uncommitted/unpushed and were not reset. No production deployment was performed (local PM2 dev API/frontend only).
- Gate 4 live authorization and production credential/vault/TLS cutover remain separate and unsigned.

---

## 12. Sign-off request (draft — no signatures recorded)

- Strategy Factory component owner: **TBD — pending confirmation**.
- Requested decision: accept internal Sprints 0–7 evidence as code-complete and authorize Sprint 8 PAPER E2E only when E1–E8 inputs and written PAPER sign-off are available.
- No approval/signature is fabricated by this report. Gate 4 remains **NOT SIGNED**.
