# Route A Alignment — Gap Analysis

**Date reconstructed:** 01 Jan 2027 (Sprint 10 documentation closeout)
**Source audit:** `ROUTE_A_CODE_AUDIT_2027-01-01.md` (findings RA-A01…RA-A12; baseline audit before Route A code)
**Status:** Internal Sprints 0–7 delivered; Sprint 8 PAPER E2E **BLOCKED** on external inputs E1–E8 + written sign-off. No finding closed on internal tests alone.

> **Post-response note (01 Jan 2027):** Kuber Alpha implemented Route A endpoints/callback consumer in code (`Ka2RouteAController`/`Ka2RouteASignalService`, `RouteASignalTests` 6/6) but has **not deployed/restarted** PAPER Gateway or enabled flags; SF aligned numeric `signal.token` (also at source intake), 404 `SIGNAL_NOT_FOUND`, current return-event subset and callback-secret fallback policy. Current migration total is **27** (4 core Route A + 2 Sprint 9B additive bugfix migrations + existing). Authoritative E1–E8 status and contract confirmations: `CONTRACT_V1_GAPS.md` and `KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md`.

---

## 1. Goodwill boundary

Strategy Factory implements only its Route A segment: source binding/intake, strict signal contract/eligibility/producer/outbox, signed dispatch to **Main Kuber Alpha** S6/Route A paths only, signed return-event consumer with read-only feedback, reconciliation, read-only status/UI/help. No direct Middleware/Vega/broker/order path or trading UI exists. PAPER-only; flags default OFF; Gate 4 NOT SIGNED.

---

## 2. Audit finding → delivery mapping

| Audit finding | Severity / linked finding | Gap found at audit | Internal delivery (Sprints) | Current status (01 Jan 2027) | Remaining gap / closure requirement |
|---|---|---|---|---|---|
| **RA-A01** | CRITICAL (SF-02/SF-03) — Canonical push | No S6 push client/outbox/mapping; legacy sync only | Sprint 1: shared service-auth signer, config/flags, additive migration `20270101000000_route_a_canonical_push` (`RouteAStrategyMapping`, `RouteACanonicalPushOutbox`), S6 client/outbox/mapping/approval gate/hooks, signed status refresh/reconcile | **Code/tests delivered**; mock S6 contract 19 tests | PAPER S6 push + `STR-` mapping/status reconciliation against real Main Kuber Alpha (E1/E3/E6); SF-04 remains PARTIAL |
| **RA-A02** | CRITICAL (SF-03) — Route A signals | No signal DTO/eligibility/producer/outbox/client; rule evaluator observe-only | Sprint 2: signal contract v1.0-RC1, eligibility gate, producer (source/evaluation/test source), migration `20270102000000_route_a_signal_outbox` (`RouteASignalOutbox`); Sprint 3: signed signal/status client, dispatch worker, unknown-status reconcile, retries | **Code/tests delivered**; 18 producer + 14 dispatch + 3 matrix tests | PAPER E2E signal accepted/verified by Main Kuber Alpha Route A (E2); SF-02 PARTIAL, SF-03 OPEN |
| **RA-A03** | HIGH (SF-01) — Source ingestion | External-source runtime ingestion removed in Stage 2; adapters/vault reusable; listed sources lack connectors/credentials | Sprint 4: non-secret source Route A binding (`GET/PUT /api/external-sources/:id/route-a`), signed provider webhook + poll intake, source-event ledger/replay + migration `20270103000000_route_a_source_events`, Aalap/HTTP adapter wiring, labelled PAPER test source, `SOURCE_CONNECTOR_MATRIX.md`; Sprint 6: connector matrix UI labels | **Code/tests delivered**; 14 intake tests; Aalap CONFIG_ONLY, Stock Options/Spread Watch/Delta Screener BLOCKED_OWNER | Real source credentials/contracts/PAPER evidence; test source not counted; **SF-01 OPEN/PARTIAL** |
| **RA-A04** | HIGH (RET-02) — Return flow | No signed callback/event store/dedupe/sequence/reconciliation/feedback | Sprint 5: return contract (10 event types), public signed callback (`POST /api/integration/kuber-alpha/route-a/return-events`), raw-body HMAC/service-id/timestamp/nonce, migration `20270104000000_route_a_return_flow` (`RouteAReturnEvent` + feedback columns), eventId dedupe, STALE/GAP, dead-letter mismatch, read-only feedback, read APIs, reconciliation | **Code/tests delivered**; 11 return-flow + 3 matrix tests; Sprint 7 PostgreSQL persistence 2/2 on scratch | Real PAPER return events consumed/verified; **RET-02 OPEN/PARTIAL** |
| **RA-A05** | HIGH (SF-04/ADM-03 contrib.) — Identity mapping | No owner/source/canonical mapping; no registry reconciliation | Sprint 1: `RouteAStrategyMapping` with `externalStrategyId`, `ownerSubLogin`, `sourceId`, `canonicalStrategyId`, `configVersion`, Kuber status; mapping API; Sprint 2: eligibility enforces mapping/owner/source/version | **Code/tests delivered**; mapping explicit, no auto-assert | Owner mapping rules + 27-strategy mapping + PAPER Kuber/Vega mapping confirmation (E3/E8); ADM-03/MKA-03 PARTIAL contribution only |
| **RA-A06** | MEDIUM — Config/flags | No Route A flags/startup validation/production refusal; no `.env.example` placeholders | Sprint 0–1 config skeleton; Sprint 6 contract-status validation, sanitized URL, health report, `main.ts` startup fail-fast, `GET /api/route-a/health`, `.env.example` Route A placeholders; Sprint 8 preflight script | **Delivered & tested**; flags OFF default; prod/PAPER/HTTPS/secret guards | No remaining internal gap; enablement blocked by E1–E8/sign-off |
| **RA-A07** | MEDIUM — Service auth | Signer embedded; inbound verifier separate/lacked service-id/callback scope checks | Sprint 1: shared `common/service-auth/service-auth.ts` signer with known vectors + legacy wrapper compatibility; Sprint 5: callback verification with `X-Service-Id: kuber-alpha`, exact raw body, timestamp tolerance, single-use nonce in `IdempotencyRecord` scope `route-a-return-nonce`, timing-safe compare | **Delivered & tested** | Owner confirmation of callback service id/secret/key/tolerance/signature path (E7, Q-04 in `CONTRACT_V1_RC1_RESPONSE.md`) |
| **RA-A08** | MEDIUM — Data model | No Route A migrations/models | Sprints 1/2/4/5 additive migrations (`RouteA*` tables + feedback columns; 25 total at Sprint 7) + Sprint 9B 2 additive bugfix migrations (`20270105000000`, `20270105000001`; 27 total current); Sprint 7 from-zero + scratch persistence + rollback drill; Sprint 9B scratch from-zero 13 files/66 tests | **Delivered & verified** | None internal; additive tables remain unused with flags OFF; no destructive changes |
| **RA-A09** | MEDIUM — Operability/UI | No Route A status/diagnostics/UI/help | Sprints 1–5 ops/status/read APIs; Sprint 6 `/readiness` read-only Route A panel, `/external-sources` Route A column + detail binding/connector-matrix card, help content/PDF (52 articles, 56 pages), runbook/rollback | **Delivered & tested** (6 frontend tests, help 16/16, Playwright live panel check) | No internal gap; PAPER runtime evidence still needed for findings |
| **RA-A10** | MEDIUM — Security guard | No architecture guard forbidding execution/Vega/order paths | Sprint 6 `route-a-security-guard.spec.ts`: backend module path/import/token scan + frontend GET-only/no-trading-controls guard; callback metadata/CSRF/throttle checks; secret redaction tests | **Delivered & tested** (11 guard tests) | Keep guard green in Sprint 8/future changes |
| **RA-A11** | LOW — Legacy compatibility | No separation/diagnostics for legacy sync vs canonical push; hooks on approval grant | Sprint 1 canonical push uses separate tables/worker/API; legacy `StrategySyncOutbox`/`StrategyImportLink` untouched; hooks in `strategies.service.ts` / `strategy-testing.service.ts`; legacy compatibility tests in Sprint 1 suite | **Delivered & tested** | Legacy/72-definition reconciliation confirmation remains part of SF-04 PAPER evidence |
| **RA-A12** | LOW — External blocker tracking | PAPER S6 enablement/PO-9, Main Route A API, mapping data, source APIs, RC1 sign-off not supplied | Tracked across plan §8, `SOURCE_CONNECTOR_MATRIX.md`, completion report §9, `SPRINT8_ENTRY_GATE_PREFLIGHT.md`, `ACKNOWLEDGEMENT.md` | **Tracked; all still OPEN** | E1–E8 inputs + written PAPER sign-off required to unblock Sprint 8 |

---

## 3. Deliverable / plan gap summary

| Plan deliverable | Status |
|---|---|
| Branch/baseline checkpoint | Branch `feature/route-a-alignment`; Route A commits `97fe263`, `23d03de`, `17c4c84`; pushed; PR #1. Pre-existing/concurrent dirty tree preserved/uncommitted; baseline reconstructed in `BASELINE.md` |
| Prisma migrations + rollback | 6 Route A additive migrations (4 core + 2 Sprint 9B bugfix; 27 total); Sprint 7 scratch from-zero (25) + rollback drill verified; Sprint 9B scratch from-zero 13 files/66 tests with 27 migrations; runbook documents rollback |
| S6 canonical push client/outbox/status + tests | Delivered Sprint 1 (mock S6 contract); PAPER verification pending E1/E6 |
| Route A signal producer/client/outbox/status + source intake/connector matrix | Delivered Sprints 2–4; PAPER verification pending E2/E4 |
| Signed return callback + reconciliation + ops APIs | Delivered Sprint 5; PAPER verification pending E2/E7 |
| Config/flag docs + `.env.example` + runbook/rollback | Delivered Sprints 1/6; preflight script Sprint 8 |
| Tests unit + contract + security/architecture guard + evidence pack | Delivered Sprints 1–7; PASS internal only; PAPER evidence pending Sprint 8 |
| Missing Sprint 0 docs (`BASELINE`, `GAP_ANALYSIS`, `CONTRACT_V1_RC1_RESPONSE`, `PAPER_TEST_STRATEGY_PLAN`, `ACKNOWLEDGEMENT`) | **Created in Sprint 10 documentation closeout** |
| `docs/route-a/` evidence pack + final completion report | Evidence pack delivered Sprint 7 + `sprint8-preflight.json`; completion report draft `ROUTE_A_COMPLETION_REPORT.md`; PAPER section pending |

---

## 4. Honest remaining gaps (all external or PAPER-dependent)

1. **E1** PAPER S6 push enablement + PO-9 service principal/secret accepted by Gateway + test owner/source IDs.
2. **E2** Main Kuber Alpha Route A RC1 endpoints deployed/active in PAPER and PAPER base URL (Kuber code implemented `Ka2RouteAController`/`Ka2RouteASignalService`, not yet deployed/restarted).
3. **E3/E8** Owner/source/externalStrategyId mapping rules, 27-strategy mapping, Kuber identity/Vega PAPER mapping confirmation.
4. **E4** Real source owner credentials/contracts (Aalap; Stock Options/Spread Watch/Delta Screener) — SF-01 cannot close without them.
5. **E5** PAPER test strategy selection and expected Rulebook/Risk outcomes (`PAPER_TEST_STRATEGY_PLAN.md` template, selection pending).
6. **E6/E7** Formal RC1 acceptance/`PAPER_APPROVED`, callback secret/key + allowlist, reconciliation expectations (open questions in `CONTRACT_V1_RC1_RESPONSE.md`).
7. **Sprint 8** PAPER E2E + failure drills + PAPER evidence + honest finding closure — **not started (BLOCKED)**.
8. **Gate 4** live authorization remains separate and **NOT SIGNED**.

No audit finding is marked closed; all internal code/test status is explicitly separated from PAPER closure requirements.
