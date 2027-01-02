# Route A PAPER E2E Execution Runbook (Sprint 8 — External-Gated)

**Date:** 01 Jan 2027
**Status:** READY TO EXECUTE ONLY AFTER E1–E8 + WRITTEN PAPER SIGN-OFF. **NOT EXECUTED.**
**Boundaries:** PAPER-only; non-production; flags default OFF; no activation/deployment/orders by Strategy Factory; no direct Middleware/Vega/broker path; Gate 4 remains **NOT SIGNED** and live trading NOT AUTHORISED.

Use with `ROUTE_A_RUNBOOK_AND_ROLLBACK.md`, `SPRINT8_ENTRY_GATE_PREFLIGHT.md` and `ROUTE_A_COMPLETION_REPORT.md`.

---

## 1. Entry gate (must all be true before any PAPER request)

- [ ] E1: PAPER S6 push enabled (`StrategyFactory:PushEnabled=true`); PO-9 service principal/shared secret accepted by Gateway (previous signed health 401 = credential mismatch, not missing S6 endpoint); test ownerSubLogin/sourceId confirmed. Kuber S6 endpoint exists default OFF.
- [ ] E2: Main Kuber Alpha Route A RC1 endpoints deployed/active in PAPER (`POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`; code implemented in `Ka2RouteAController`/`Ka2RouteASignalService`, defaults OFF, PAPER deploy/restart pending) and PAPER base URL/TLS supplied.
- [ ] E3: Owner/source mapping rules confirmed (`ownerSubLogin` `^K[0-9]{2}-[0-9]{2}$`; `externalStrategyId=SF-STRAT-*` accepted; sourceId ACTIVE and owned by same Sub Login with active strategy-source binding); selected test strategies mapped explicitly (no auto-map).
- [ ] E4: Required source credentials/contracts supplied (or explicitly approved labelled PAPER test source for pipeline validation only — cannot close SF-01); Aalap remains CONFIG_ONLY; Stock Options/Spread Watch/Delta Screener remain BLOCKED_OWNER until owners deliver.
- [ ] E5: PAPER test strategies + expected Rulebook/Risk/Vega PAPER outcomes + source event examples selected. All strict Kuber ownership prerequisites must be satisfied before signal acceptance: owner Sub Login ACTIVE + Customer ownership; canonical strategy `STR-…-Kxx-yy` ACTIVE (S6 push only registers `REGISTERED_INACTIVE`; PAPER four-eyes Kuber lifecycle activation required — SF never activates); S6 external map matching `externalStrategyId`; active source owned by same Sub Login + active strategy-source binding; exactly one ACTIVE execution-eligible broker account owned by Customer; active Rulebook assignment/approved PAPER policy. SF local eligibility is necessary, not sufficient; Kuber Alpha is the validating authority and there is no direct fallback.
- [ ] E6: Formal RC1 acceptance / `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED` (or `SIGNED`); never auto-set by code. `definitionSha256` is 64 hex; Kuber fingerprint `version|definitionSha256|canonicalDefinition`; confirm canonical-definition scope with owner before PAPER.
- [ ] E7: Callback secret choice confirmed — dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` (preferred) or approved shared `KUBER_ALPHA_SERVICE_SECRET` PAPER fallback (preflight then reports `ROUTE_A_RETURN_CALLBACK_SECRET_SHARED` warning, not blocker); callback URL/network allowlist/TLS and reconciliation expectations confirmed.
- [ ] E8: Kuber identity/Vega PAPER mapping confirmed by operator (Customer, Sub Login, broker account, Rulebook assignment, Vega StrategySet; explicit allocation only).
- [ ] Written PAPER sign-off recorded (`ROUTE_A_PAPER_SIGNOFF_REF` and/or `docs/route-a/PAPER_E2E_SIGNOFF.json` with `signedOff: true`, `environment: PAPER`).
- [ ] `npm run route-a:paper-preflight` exits **0** (all flags enabled + valid PAPER config + allowlist/source IDs + callback secret (dedicated or approved shared fallback) + sign-off present).
- [ ] Confirm Gate 4 still NOT SIGNED; production env untouched.

Example PAPER-only env checklist (values supplied by owner; never commit secrets):

```text
ROUTE_A_ENV=PAPER
ROUTE_A_PAPER_ONLY=true
ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED        # only after written sign-off
ROUTE_A_CANONICAL_PUSH_ENABLED=true
ROUTE_A_SIGNAL_FEED_ENABLED=true
ROUTE_A_SOURCE_INTAKE_ENABLED=true
ROUTE_A_RETURN_CALLBACK_ENABLED=true
ROUTE_A_RECONCILIATION_ENABLED=true
ROUTE_A_PAPER_STRATEGY_ALLOWLIST=<approved test strategy id(s)>
ROUTE_A_SOURCE_IDS=<approved test source id(s)>
ROUTE_A_DEFAULT_OWNER_SUB_LOGIN=<Kxx-yy if agreed>   # or explicit mapping table
ROUTE_A_RETURN_CALLBACK_SECRET=<dedicated secret>   # preferred; or use approved shared KUBER_ALPHA_SERVICE_SECRET PAPER fallback
ROUTE_A_PAPER_SIGNOFF_REF=<written sign-off reference>
KUBER_ALPHA_BASE_URL=<PAPER Main Kuber Alpha URL>
KUBER_ALPHA_SERVICE_ID=strategy-factory
KUBER_ALPHA_SERVICE_SECRET=<PO-9 PAPER principal secret>
# optional confirmations: ROUTE_A_SIGNAL_PATH / STATUS_PATH / CALLBACK_PATH as frozen defaults
```

**Do not enable production or live; do not run `governance:approvals --live`; do not start any execution/ASTRA path.**

---

## 2. Pre-run setup (PAPER)

1. Apply the PAPER-only env in the isolated PAPER runtime (not production), restart API, and verify `GET /api/route-a/health` → `READY` (flags enabled, no configuration errors, blockers only expected unsigned-contract/shared-secret items resolved).
2. Verify `GET /api/route-a/status` shows mapping/outbox/signal/source/return summaries and no secret values.
3. Create explicit mapping(s) (`PUT /api/route-a/strategies/:strategyId/mapping`) for the selected PAPER test strategy/strategies with confirmed `ownerSubLogin`, `sourceId` and `externalStrategyId`; enqueue canonical push (`POST /api/route-a/canonical-push/strategies/:strategyId/enqueue`) and process (`POST /api/route-a/canonical-push/process`).
4. Confirm canonical `STR-...` mapping and status refresh via `POST /api/route-a/canonical-push/strategies/:strategyId/refresh-status` / `reconcile`; record `externalStrategyId`, `canonicalStrategyId`, `configVersion`, `kuberStrategyStatus`.
5. Confirm Main Kuber Alpha PAPER strategy lifecycle (four-eyes PAPER activation per Kuber process) and Middleware/Rulebook/Risk/Vega PAPER readiness for the test strategy; record operator confirmation (SF never activates).

---

## 3. Positive path (capture redacted evidence at each step)

Run one controlled PAPER entry signal through the full chain and record IDs/timestamps:

1. **Input source event** — approved PAPER source: signed provider webhook `POST /api/external-sources/:id/webhook` or poll `POST /api/route-a/sources/:sourceId/poll` (or explicitly approved labelled test source `POST /api/route-a/test-source/events`). Record source event row (`sourceId`, `eventKey`, `status=EMITTED`, no held reason).
2. **SF intake/eligibility/producer** — confirm `RouteASignalOutbox` row `status=PENDING` with `signalId` (`SF-SIG-...`), `idempotencyKey`, `correlationId`, strict contract fields. Validation is Kuber-aligned: `signal.token` must be the instrument's numeric exchange/Surya token (positive Int64; non-numeric tokens rejected/held: `INVALID_SIGNAL_TOKEN` / source-intake hold); `quantity` positive integer; `LIMIT`/`SL` require `price > 0`; `SL`/`SL-M` require `triggerPrice > 0`; IDs/keys safe patterns (`INVALID_IDEMPOTENCY_KEY`/`INVALID_SOURCE_ID`/`INVALID_EXTERNAL_STRATEGY_ID`/`INVALID_CANONICAL_STRATEGY_ID`); source binding owner must match the mapped owner (`ROUTE_A_SOURCE_OWNER_MISMATCH`).
3. **Dispatch to Main Kuber Alpha** — `POST /api/route-a/signals/process`; confirm signed `POST /api/v2/route-a/signals` outcome (202/200 accepted or pending); record `routeARequestId`, status transition `ACCEPTED`/`PENDING_MAIN`. Synchronous `202 ACCEPTED`/`200 idempotent replay` **is** acceptance — do not wait for a `SIGNAL_ACCEPTED` callback (Kuber does not currently emit `SIGNAL_ACCEPTED`, `TRADE`, or `POSITION`; it emits `SIGNAL_REJECTED` and `ORDER_ACKNOWLEDGED|ORDER_PARTIALLY_FILLED|ORDER_FILLED|ORDER_REJECTED|ORDER_CANCELLED|ORDER_MODIFIED`).
4. **Main → Middleware Rulebook/Risk → Vega PAPER** — executed by Main Kuber Alpha/middleware/operator; record Rulebook/Risk decision, PAPER order/fill IDs returned through Kuber contracts (never direct from SF). Unknown status query returns HTTP 404 `SIGNAL_NOT_FOUND`: for UNKNOWN POST outcome SF may requeue same `signalId`/payload/`Idempotency-Key`; for locally ACCEPTED/PENDING rows it flags mismatch without overwriting local status.
5. **Return flow** — Main Kuber Alpha sends signed `POST /api/integration/kuber-alpha/route-a/return-events` (currently `SIGNAL_REJECTED` + `ORDER_*` events as applicable; SF accepts full 10-type set read-only if added later) to SF callback; confirm `RouteAReturnEvent` rows APPLIED with sequence progression, `RouteASignalOutbox.latestReturnStatus`/`returnFeedback`/`filledQuantity`/`averagePrice` updated as read-only feedback.
6. **Reconciliation** — `POST /api/route-a/returns/reconcile` / `POST /api/route-a/signals/reconcile`; confirm signed `GET /api/v2/route-a/signals/{signalId}/status` matches stored state (no mismatch unless intentionally tested), no duplicate signals created.
7. **Exit / square-off path** (if in PAPER scope): repeat source → signal (`EXIT`/`SQUARE_OFF`) → Main/Middleware/Vega PAPER → return events; confirm read-only feedback and no SF order path.
8. **UI check** — `/readiness` Route A mapping/deployment operator panel (admin/trader) and read-only alignment panel, plus `/external-sources`, show the PAPER mappings/signals/return events; confirm S6 actions respect flag/RBAC, no strategy activation/order/execution controls, and no secret leak.

### Evidence capture template (save redacted samples under `docs/route-a/evidence/`)

- Run metadata: date/time UTC, environment `PAPER`, operator names, written sign-off reference, SF branch/commit, Main Kuber Alpha version, middleware/Vega PAPER build.
- Strategy: name, `externalStrategyId`, `canonicalStrategyId`, configVersion, `ownerSubLogin`, `sourceId`, Kuber PAPER status.
- Correlation chain: source event key → `signalId` / `correlationId` / `idempotencyKey` → `routeARequestId` → PAPER order/trade IDs → return `eventId`s/sequences → SF feedback snapshot.
- Redacted request/response samples: all `X-Service-*` signatures/nonces/secrets replaced with `<redacted>`; bodies trimmed/secret-scanned.
- Timeline: each state transition with timestamp and source of truth (SF outbox/api, Kuber response, return callback).
- Reconcile result: checked/found/notFound/mismatches/errors.
- Secret/evidence scan: confirm no secret values in logs/evidence/status responses.
- No-live confirmation: Gate 4 NOT SIGNED, no production/live deployment, no live orders.

---

## 4. Failure drills (PAPER; run after positive path, capture evidence)

1. **Unapproved / unmapped / inactive strategy** — producer blocks (`ROUTE_A_APPROVAL_REQUIRED`, `ROUTE_A_MAPPING_REQUIRED`, `ROUTE_A_SOURCE_NOT_ACTIVE`/allowlist) with no HTTP to Main and no outbox row/held source event.
2. **Invalid owner/source** — mapping/eligibility rejects owner pattern/mismatch or source mismatch; no signal emitted.
3. **Idempotency conflict / replay** — repeat same signalId/key or duplicate provider event; confirm duplicate/one logical row, idempotent replay handled, no duplicate signal/order.
4. **Main/Middleware timeout or 503** — simulate/observe timeout/503/504; confirm SF `UNKNOWN` → signed status query; status 404 `SIGNAL_NOT_FOUND` requeues with the same `signalId`/`idempotencyKey`/payload; 504 `UNKNOWN_RECONCILIATION_REQUIRED` handled via signed status/reconcile; no new key; no direct fallback; retry/requeue per outcome; dead-letter after max attempts.
5. **Downstream Rulebook/Risk reject** — Main returns 202/422 reject or return `SIGNAL_REJECTED`; confirm SF records REJECTED reason, read-only feedback, no retry storm, no execution.
6. **Callback duplicate / nonce replay / stale / gap / invalid signature** — signed callback repeats (with Kuber's current `SIGNAL_REJECTED`/`ORDER_*` subset and/or extra types): duplicate eventId → duplicate ack no reapply; reused nonce → 401; stale/out-of-order → `STALE`; gap → `GAP` + status reconcile; bad/tampered/expired signature → 401 nothing stored; unknown signal/mismatch → `DEAD_LETTER` with reason.
7. **No direct fallback proof** — confirm SF outbound traffic only to `KUBER_ALPHA_BASE_URL` S6/Route A paths; no Middleware/Vega/broker/order requests from SF; architecture guard tests green.

Record pass/fail, evidence, and any new defects (do not hide failures). If any drill fails due to code, open a defect and fix under normal review; do not fake PAPER evidence.

---

## 5. Finding closure criteria (update only with PAPER evidence)

| Finding | Closure requirement | Evidence to attach |
|---|---|---|
| SF-01 | Real source connector/PAPER evidence (test source alone insufficient) | Source connector status `CONNECTED_PAPER`, credentials/contract owner confirmation, source event → signal → PAPER flow evidence |
| SF-02 | SF signal request accepted/verified by Main Kuber Alpha PAPER | Signal `ACCEPTED`/reconcile evidence + `routeARequestId` + no direct fallback |
| SF-03 | Full PAPER chain Main → Middleware Rulebook/Risk → Vega → return | Rulebook/Risk decision, PAPER order/fill, return callback/reconciliation evidence |
| SF-04 | S6 canonical push + `STR-` mapping/status reconciliation on PAPER | Signed push ACK, `STR-...`, status refresh/reconcile evidence; legacy/27-definition reconciliation note |
| ADM-03 / MKA-03 | Kuber-led canonical mapping consistency | Kuber owner confirmation/evidence |
| RET-02 | Route A return events consumed/verified in PAPER | Signed callback events APPLIED, feedback fields, reconcile clean/mismatch handling |
| Stage 2 boundary | No execution/order/trading UI/transport in SF | Architecture guard + code review + PAPER evidence |

**Current status (01 Jan 2027, post Kuber Alpha response):** Kuber Route A endpoints are implemented in code (`Ka2RouteAController`/`Ka2RouteASignalService`, `RouteASignalTests` 6/6) but **not deployed/restarted**; all E1–E8 remain pending/blocked as tracked in `CONTRACT_V1_GAPS.md`. SF `route-a:paper-preflight` remains **exit 1** with 5 blockers + 1 shared-callback-secret warning. No PAPER run has started.

If PAPER evidence is partial, mark findings PARTIAL with exact remaining gaps — never close on mocks/unit tests.

---

## 6. Post-run rollback / cleanup (PAPER)

1. Disable all `ROUTE_A_*` flags (or `ROUTE_A_ENV=DISABLED`) in the PAPER runtime and restart API; confirm `/api/route-a/health` `DISABLED` and actions 503.
2. Remove any temporary PAPER allowlist/source/mapping entries only per owner instruction; preserve evidence copies (redacted) under `docs/route-a/evidence/`.
3. Confirm no production/live config changed, Gate 4 NOT SIGNED, no live orders; record PAPER runtime IDs (no secrets).
4. If urgent stop during PAPER: flags OFF + restart; optionally `ROUTE_A_WORKER_DISABLED=true`; inbound callback can be blocked at network edge; additive tables can remain unused (do not drop in production). See `ROUTE_A_RUNBOOK_AND_ROLLBACK.md` §4.

---

## 7. Post-run deliverables

- PAPER evidence pack additions (redacted) under `docs/route-a/evidence/`.
- Final `ROUTE_A_COMPLETION_REPORT.md` update with PASS/FAIL outcomes and honest finding statuses.
- Sign-off request/record (PAPER scope only); Gate 4 stays separate and unsigned unless separate management process completes.
