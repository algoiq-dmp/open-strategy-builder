# Route A Contract v1.0-RC1 — Gaps, Alignment Status & E1–E8 Tracker

**Date:** 01 Jan 2027
**Status:** **NOT SIGNED** — `ROUTE_A_CONTRACT_STATUS=TBD`; code never self-sets `SIGNED`/`PAPER_APPROVED`.
**Scope:** Strategy Factory side of the RC1 draft contract (S6 canonical push, Route A signal/status, signed return callback, source intake, reconciliation).
**References:**
- `docs/route-a/CONTRACT_V1_RC1_RESPONSE.md` (implemented SF assumptions, Q-01…Q-21)
- `docs/route-a/KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md` (SF response to Kuber's implementation/E1–E8 response)
- `KUBER_ALPHA_ROUTE_A_E1_E8_RESPONSE_2027-01-01.md` / `E:\Kuber Alpha080826_Rohit\KuberAlpha_Deployment_Package\docs\kuber-alpha-2.0\route-a-rc1\00_IMPLEMENTATION_AND_E1_E8_RESPONSE.md`
- `docs/route-a/KUBER_ALPHA_DEVELOPMENT_REQUEST_AND_TEST_REQUIREMENTS_2027-01-01.md` (frozen SF handover; SHA-256 `CE0A6240DA7EBB35F2DB57336E604CCB9378E151DB4413BEF6878A4251EF4E0A`)

> This tracker records contract alignment only. It does not grant PAPER/live approval, does not close SF findings, and does not change flags (all Route A flags remain **OFF**).

---

## 1. Contract alignment matrix (post Kuber response 01 Jan 2027)

| Contract point | SF implementation | Kuber Alpha response | Alignment status |
|---|---|---|---|
| Service auth (S6/Route A outbound) | `X-Service-*` HMAC-SHA256 over `METHOD\nPATH\nsha256(rawBody)\ntimestamp\nnonce`, `X-Service-Id: strategy-factory`, no JWT fallback | Service auth middleware includes `/api/v2/route-a`; RC1 error codes `AUTH_FAILED`, `SIGNATURE_INVALID`, `NONCE_REPLAY`, `TIMESTAMP_INVALID`, `ROUTE_A_UNAVAILABLE` | **Aligned in code/tests**; E1 PAPER secret/PO-9 principal still pending |
| S6 canonical push | `POST/PUT /api/v2/strategy-factory/strategies`, status/health; approval-only; `REGISTERED_INACTIVE`; legacy sync untouched | Code exists default OFF; `StrategyFactory:PushEnabled=false` default; approval `APPROVED|PENDING|REJECTED`; only APPROVED writes `REGISTERED_INACTIVE`; `definitionSha256` 64 hex; fingerprint `version|definitionSha256|canonicalDefinition` | **Aligned** except `definitionSha256` canonical-definition scope to confirm with owner before PAPER (E6); PAPER enablement pending (E1) |
| `signal.token` type | Positive Int64 numeric string/integer only (`1…9223372036854775807`); numeric strings normalised to canonical digits; provider intake rejects non-numeric early; error `INVALID_SIGNAL_TOKEN` | `Ka2RouteASignalService.ParseToken` requires positive Int64 numeric token (JSON integer or numeric string) | **Aligned** (SF change + tests) |
| Signal request/status paths & headers | `POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`; `Idempotency-Key` = body `idempotencyKey`; `X-Correlation-Id` = body `correlationId`; 64 KB max | Same paths; 64 KB max; standard RC1 envelope; `202` accepted `status=ACCEPTED|PENDING`, `routeARequestId`, `idempotentReplay`, `correlationId`; `200` replay; `409 IDEMPOTENCY_CONFLICT` | **Aligned in code/tests**; PAPER deploy/base URL pending (E2) |
| Unknown status query | HTTP 404 `SIGNAL_NOT_FOUND` parsed as remote not-found; UNKNOWN POST can requeue same `signalId`/payload/`Idempotency-Key`; accepted/pending local row with 404 flags mismatch without overwriting local status | Unknown status returns HTTP **404 `SIGNAL_NOT_FOUND`** (not 200 `{found:false}`) | **Aligned** (existing dispatch tests; no code change needed) |
| Signal outcome/error catalogue | 202/200 accepted/pending/replay; 400/401/403/409/422 permanent REJECTED; 429/5xx retry/backoff/dead-letter; 503/timeout UNKNOWN → status query; no direct fallback | `400 INVALID_SIGNAL_REQUEST`; `401 AUTH_*`; `403 OWNER_SUBLOGIN_*/STRATEGY_OWNERSHIP_MISMATCH/SOURCE_*`; `404 SIGNAL_NOT_FOUND/SOURCE_NOT_FOUND`; `409 IDEMPOTENCY_CONFLICT`; `422 STRATEGY_*/RULEBOOK_REJECTED/RISK_REJECTED/RMS_REJECTED/RISK_*/KILL_SWITCH_ACTIVE/VEGA_READINESS_BLOCKED`; `429 RATE_LIMITED` + `Retry-After: 60`; `503 ROUTE_A_UNAVAILABLE`; `504 UNKNOWN_RECONCILIATION_REQUIRED` | **Aligned in code/tests** (catalogue matches; no live PAPER proof yet) |
| Return callback auth & secret | `POST /api/integration/kuber-alpha/route-a/return-events`; headers `X-Service-Id: kuber-alpha`, `X-Service-Timestamp/Nonce/Signature` (+ optional `X-Service-Event-Id/Type`); raw-body HMAC; tolerance 300 s; single-use nonce; dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` or shared `KUBER_ALPHA_SERVICE_SECRET` fallback (preflight warns `ROUTE_A_RETURN_CALLBACK_SECRET_SHARED`) | Callback path/headers/canonical/tolerance same; `RouteA:CallbackSecret` preferred, shared `ServiceAuth:Secret` allowed for PAPER fallback; retries 429/5xx/timeout; dead-letter 401/403/422 | **Aligned**; E7 secret/callback URL/allowlist via sealed channel pending |
| Return event types | Accepts 10 RC1 types; read-only feedback; eventId dedupe; STALE/GAP; unknown/mismatch DEAD_LETTER; sequence per `(signalId, clientOrderId)` | Currently emits `SIGNAL_REJECTED`, `ORDER_ACKNOWLEDGED`, `ORDER_PARTIALLY_FILLED`, `ORDER_FILLED`, `ORDER_REJECTED`, `ORDER_CANCELLED`, `ORDER_MODIFIED`; **no separate `SIGNAL_ACCEPTED`/`TRADE`/`POSITION`** | **Aligned**: SF treats synchronous `202`/`200` as acceptance and does not require `SIGNAL_ACCEPTED`/`TRADE`/`POSITION`; extra types remain accepted if added later |
| Strict PAPER ownership/identity prerequisites | Local eligibility gate (approval, canonical mapping, owner/source binding, allowlist) — necessary, not sufficient; SF never self-asserts owner/customer identity or activates | Requires owner Sub Login ACTIVE + Customer ownership + canonical `STR-…-Kxx-yy` ACTIVE + S6 external map match + active same-owner source/binding + exactly one ACTIVE execution-eligible broker account + active Rulebook/PAPER policy + Vega mapping via shared authority | **Aligned/accepted**: Kuber Alpha is validating authority; E3/E5/E8 inputs pending; SF will not fabricate mapping |
| Source intake / labelled PAPER test source | Per-source binding, signed webhook/poll, source-event ledger/replay, Aalap adapter path (CONFIG_ONLY), generic HTTP adapter, `POST /api/route-a/test-source/events` labelled `testOnly:true` / `PAPER_TEST_SOURCE` (not a connector) | Source registry/admin APIs exist; Aalap/Stock Options/Spread Watch/Delta Screener credentials/contracts pending; test source PAPER-only, not a real connector | **Aligned**; E4 blocked owner; SF-01 stays OPEN |
| Reconciliation | Signed status queries only; flags mismatches (including local accepted/pending + `SIGNAL_NOT_FOUND`); no duplicate signals/auto-resend | Status lookup by deterministic signalId correlation; replay/conflict semantics; reconciliation expectations pending (E7) | **Code-ready**; PAPER cadence/mismatch expectations pending (E7) |

---

## 2. Confirmation questions status (Q-01…Q-21)

| Q | Topic | Status after Kuber response |
|---|---|---|
| Q-02 | Inbound callback service id/secret choice/replay | **Resolved in principle**: `kuber-alpha`; dedicated `RouteA:CallbackSecret` preferred; shared PAPER fallback allowed; SF nonce/tolerance implemented; final E7 secret delivery pending |
| Q-04 | `definitionSha256` scope/canonicalisation | **Partially resolved**: 64 hex + fingerprint `version|definitionSha256|canonicalDefinition`; exact canonical-definition scope still to confirm with owner before PAPER (E6) |
| Q-06/Q-07 | S6 ACK fields, `REGISTERED_INACTIVE`, PAPER push enablement/base URL | **S6 contract fields accepted by Kuber**; PAPER enablement/secret/base URL pending (E1) |
| Q-08/Q-09 | Request schema/enums/paths, response shapes, status codes | **Resolved** by Kuber response §3 item 6 (aligned to SF handling) |
| Q-10 | Unknown status 404 vs 200 found:false | **Resolved**: HTTP 404 `SIGNAL_NOT_FOUND`; SF handles 404 as remote not-found/mismatch per flow |
| Q-11 | Retry/timeout/rate limits | **Resolved in principle**: `429 RATE_LIMITED` + `Retry-After: 60`, 503/504 unknown semantics; SF retry/backoff implemented; PAPER limits to observe |
| Q-12 | `sourceType`/required fields per source | **Still open for source owners** (E4) — no fabricated contracts; provider fields held when missing |
| Q-13/Q-14/Q-15/Q-16 | Return event types/fields/status semantics/retry/gap | **Subset resolved**: current emitted types + headers/signature/retry/dead-letter confirmed; `SIGNAL_ACCEPTED`/`TRADE`/`POSITION` not currently emitted and not required by SF; status/fill semantics to observe in PAPER |
| Q-17/Q-18/Q-19 | Aalap/external source fields, test source usage | **Open** — E4 source-owner inputs; test source PAPER-only for pipeline validation (does not close SF-01) |
| Q-20 | Reconciliation cadence/expectations | **Open** — E7 confirmation pending |
| Q-21 | Error catalogue alignment | **Aligned** to Kuber response §3 item 6 (see matrix above) |
| Q-01/Q-03/Q-05 | Canonical signature path, approval status mapping, IDs/owner regex/sourceId | Q-01/Q-05 **aligned** by paths/IDs in Kuber response (`SF-STRAT-*`, `Kxx-yy`, active source owned by same Sub Login); Q-03 approval mapping **aligned** (`APPROVED` only writes `REGISTERED_INACTIVE`); PAPER verification in E1/E6 |

---

## 3. E1–E8 current status (nothing marked complete until inputs actually arrive)

| ID | Required input | Code-ready? | Status | Owner / next action |
|---|---|---|---|---|
| **E1** | PAPER S6 `StrategyFactory:PushEnabled=true`; PO-9 service principal/shared secret matching Gateway; test `ownerSubLogin`/`sourceId`; PAPER restart | SF S6 push code/tests ready; Kuber S6 endpoint exists default OFF | **PENDING** — local signed S6 health was 401 (credential mismatch, not missing endpoint); flags OFF | Kuber/Programme owner: enable PAPER flag, provision/rotate service secret via sealed channel, confirm test owner/source, restart PAPER Gateway |
| **E2** | Main Kuber Alpha Route A endpoints deployed in PAPER + PAPER base URL/TLS; approved PAPER flags (`RouteA:Enabled`, Execution Authority/Policy, `EventDelivery:Enabled`); callback base URL/secret/network allowlist | SF signal/status client + dispatch/reconcile ready; Kuber code implemented (`Ka2RouteAController`/`Ka2RouteASignalService`) and tests 6/6 | **PENDING deploy** — implemented in Kuber code but not deployed/active; running Gateway not restarted; SF flags OFF | Kuber owner: PAPER deploy/restart with approved flags, supply PAPER base URL, confirm reachability |
| **E3** | Owner/Sub Login + source mapping rules; `externalStrategyId` convention; selection/mapping of first PAPER strategy from 27/72 definitions | SF explicit mapping table/API ready; no auto-map/self-assert | **PENDING owner** — mapping 0 rows; IDs not supplied | Programme/Kuber owner: select strategy subset, provide `ownerSubLogin`, `sourceId`, `externalStrategyId` (SF-STRAT-* accepted) |
| **E4** | Real source-owner APIs/credentials/contracts (Aalap Call; Stock Options; Spread Watch; Delta Screener; other named screeners) | Generic signed webhook/poll/ledger/replay + Aalap adapter path tested locally; test source labelled test-only | **BLOCKED_OWNER** — Aalap CONFIG_ONLY; Stock Options/Spread Watch/Delta Screener BLOCKED_OWNER; SF-01 OPEN | Source owners: deliver contracts/credentials/samples/execution fields via sealed channel; PAPER test source cannot close SF-01 |
| **E5** | PAPER test strategy selection + expected Rulebook/Risk/Vega PAPER outcomes + source event examples; strict Kuber prerequisites (Customer/broker account/Rulebook/Vega mapping/ACTIVE canonical strategy/four-eyes activation) | PAPER test strategy plan + test matrix template ready; no expected outcomes invented | **PENDING Programme/owner** — none selected/activated; 27 strategies remain READY candidates | Owner/Kuber operator: select strategy, complete S6 push → canonical ACTIVE lifecycle → external map/source binding → broker/Rulebook/Vega PAPER mapping |
| **E6** | Formal RC1 acceptance / `PAPER_APPROVED` sign-off; `definitionSha256` scope confirmation; contract change sign-off | Contract response/alignment docs ready; code never self-sets `SIGNED`/`PAPER_APPROVED` | **PENDING owner sign-off** — `ROUTE_A_CONTRACT_STATUS=TBD` | Programme/Kuber owner: written acceptance + sign-off reference (`ROUTE_A_PAPER_SIGNOFF_REF` / sign-off JSON only after real approval) |
| **E7** | Callback secret/key choice (dedicated recommended; shared PAPER fallback acceptable), callback URL/network allowlist/TLS, reconciliation expectations | SF callback supports dedicated/fallback with warning; preflight converts missing dedicated secret to warning when shared service secret exists; replay/dedupe/STALE/GAP/dead-letter tested | **PENDING secure channel** — no dedicated secret/allowlist; local signed tests only | Kuber/Programme owner: choose/provision secret with Kuber `RouteA:CallbackSecret` or shared fallback, confirm callback URL/allowlist + reconcile cadence |
| **E8** | Kuber identity/Vega PAPER explicit operator mapping (Customer, Sub Login, broker account, Rulebook assignment, Vega StrategySet) | SF stores explicit mapping only; no identity assertion/activation/orders | **PENDING operator/owner** — no PAPER mapping asserted | Kuber operator: allocate PAPER Customer/Sub Login/broker/Vega/Rulebook mapping; confirm in writing |

---

## 4. Safety state

- All Route A flags remain **OFF** in local env; `ROUTE_A_ENV` unset/DISABLED; `ROUTE_A_CONTRACT_STATUS=TBD`.
- `route-a:paper-preflight` remains fail-closed: **exit 1**, `readyForPaperE2E:false` (flags not enabled, contract TBD, allowlist empty, source IDs empty, PAPER sign-off missing; shared callback-secret fallback warning only).
- No `PAPER_APPROVED`/`SIGNED` claim; no PAPER E2E evidence; no external PAPER/live calls; no activation/orders.
- Findings remain **SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL**; **Gate 4 NOT SIGNED**.
