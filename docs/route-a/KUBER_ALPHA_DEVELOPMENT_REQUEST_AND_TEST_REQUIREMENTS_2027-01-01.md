# Strategy Factory → Kuber Alpha — Route A Development Status & Test Requirements

**Date:** 01 Jan 2027
**From:** Strategy Factory (Route A implementation team)
**To:** Kuber Alpha / Main Kuber Alpha / common Middleware owners
**Subject:** Route A integration status, required Kuber Alpha deliverables, and PAPER test inputs needed before strategy testing can begin
**Status:** Strategy Factory-side internal code-complete (draft, local/mock verification only); PAPER end-to-end test **NOT STARTED / BLOCKED** on Kuber Alpha and external inputs; **Gate 4 NOT SIGNED; live trading NOT authorized; no orders/activation**.

---

## 1. Executive summary

Strategy Factory has implemented its side of **Route A**:

> Input Sources → **Strategy Factory** → **Main Kuber Alpha** → common Middleware (Rulebook + Risk/RMS) → Vega → return flow to Main Kuber Alpha/Strategy Factory

What is **already implemented and locally tested** in Strategy Factory:

- S6 canonical strategy push client/outbox/mapping against the existing Kuber Alpha push contract;
- Route A signal request contract, eligibility gate, producer/outbox, signed Main Kuber Alpha client and dispatch/reconciliation logic;
- source Route A binding, signed provider webhook/poll intake, source-event ledger/replay, Aalap/HTTP adapter wiring, labelled PAPER test source;
- signed return-event callback endpoint and read-only feedback/reconciliation;
- flags (all default OFF, PAPER-only guard, production refusal), ops/health/status APIs, read-only UI/help, migrations, and local tests.

What is **NOT complete / still blocked**:

1. **Main Kuber Alpha Route A RC1 endpoints do not exist yet** in the local Kuber Alpha source (`POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`).
2. **PAPER S6 push is not verified/enabled** for Strategy Factory (local signed S6 health probe returned 401 with the currently configured service credential).
3. **All external PAPER inputs are missing** (service principal secret/PO-9, test `ownerSubLogin` / `sourceId`, test strategy selection, callback secret/allowlist, RC1 sign-off, real source connector credentials/contracts).
4. **No PAPER end-to-end evidence exists**; findings SF-01, SF-02, SF-03, SF-04, ADM-03/MKA-03 and RET-02 remain **OPEN / PARTIAL** and are not closed.
5. **Gate 4 is NOT SIGNED**; no live/real trading is authorized.

**Request:** Kuber Alpha team please review the status and provide/confirm the items in **§5–§7** below. Once the contract/theoretical alignment is signed off and the PAPER inputs are available, Strategy Factory will enable Route A **only in PAPER mode for an allowlisted test strategy** and execute the PAPER test matrix in **§10**. Production/live trading requires separate Gate 4 authorization.

---

## 2. Current Strategy Factory status (verified)

| Check | Current result |
|---|---|
| Branch | `feature/route-a-alignment` (baseline `b9a8ffd`) — changes currently uncommitted |
| Backend `tsc --noEmit` | exit 0 |
| Route A targeted tests | **7 files / 90 tests passed** |
| Backend full suite | **777 passed / 66 skipped (843)** — integration DB tests skipped when `TEST_DATABASE_URL` is unset |
| Frontend route-a test | **6/6 passed** |
| Frontend full suite | **53 files / 482 tests passed** |
| Route A migrations | 4 additive migrations (`20270101000000` → `20270104000000`); 5 `RouteA*` tables; rollback drill documented |
| Route A env flags | **all OFF** in local env; `.env.example` defaults OFF |
| `route-a:paper-preflight` | **exit 1**, `readyForPaperE2E:false` — 6 blockers |
| Live local Kuber Alpha Route A endpoints | **not found** in Kuber Alpha source scan |
| Signed S6 health with local SF credential | **401 UNAUTHORIZED** (previously observed; owner must provision/confirm service principal) |
| PAPER sign-off file / ref | **absent** |
| Findings | **ALL OPEN/PARTIAL — none closed** |
| Gate 4 | **NOT SIGNED** |

Completion report and detailed evidence are in `docs/route-a/` (notably `ROUTE_A_COMPLETION_REPORT.md`, `SOURCE_CONNECTOR_MATRIX.md`, `PAPER_E2E_RUNBOOK.md`, `SPRINT8_ENTRY_GATE_PREFLIGHT.md`, and `evidence/`).

---

## 3. What Strategy Factory has implemented (Route A segment)

### 3.1 Canonical S6 push (Strategy Factory → Main Kuber Alpha)

Implemented client/outbox/mapping against the existing Kuber Alpha S6 contract:

- `POST /api/v2/strategy-factory/strategies`
- `PUT /api/v2/strategy-factory/strategies/{externalStrategyId}`
- `GET /api/v2/strategy-factory/strategies/{externalStrategyId}/status?ownerSubLogin=...`
- `GET /api/v2/strategy-factory/health`

Behavior:
- stores mapping/outbox before sending; retries same idempotency key/payload; handles `ACCEPTED`/`PENDING`/`REJECTED`, `idempotentReplay`, `canonicalStrategyId`, `configVersion`, `status=REGISTERED_INACTIVE`, reason codes;
- sends only approved strategies; never activates/deploys or orders;
- preserves legacy `StrategySyncOutbox` compatibility; canonical push is a separate feature-flagged path;
- service-auth headers `X-Service-Id: strategy-factory`, `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature`.

### 3.2 Route A signal publication (Strategy Factory → Main Kuber Alpha)

Implemented:
- strict RC1 signal request contract/validator (schema, IDs, owner, source, signal fields, 64 KB limit, unknown/secret field rejection);
- eligibility gate: approved strategy + existing canonical mapping + valid owner/source + local allowlist + source binding;
- producer/outbox; signed `POST /api/v2/route-a/signals` client; `GET /api/v2/route-a/signals/{signalId}/status` client;
- outcome handling: 202 ACCEPTED/PENDING, 200 replay, 400/401/403/409/422 permanent reject, 429/5xx retry/backoff/dead-letter, 503/timeout → UNKNOWN → status query/reconcile, no fallback/direct execution;
- no direct Middleware/Vega/broker call path (architecture guards enforce this).

Expected Kuber Alpha target paths:
- `POST /api/v2/route-a/signals`
- `GET /api/v2/route-a/signals/{signalId}/status`

### 3.3 Return flow (Main Kuber Alpha → Strategy Factory)

Implemented signed callback endpoint on Strategy Factory:

- `POST /api/integration/kuber-alpha/route-a/return-events`
- headers: `X-Service-Id: kuber-alpha`, `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature`, optional `X-Service-Event-Id` / `X-Service-Event-Type`;
- raw-body HMAC-SHA256 over `POST\n/api/integration/kuber-alpha/route-a/return-events\nsha256_hex(rawBody)\ntimestamp\nnonce`;
- single-use nonce, timestamp tolerance (default 300 s), eventId dedupe, monotonic sequence handling, STALE/GAP handling, unknown/mismatch dead-letter, sanitized ledger, read-only feedback only;
- supported event types: `SIGNAL_ACCEPTED`, `SIGNAL_REJECTED`, `ORDER_ACKNOWLEDGED`, `ORDER_PARTIALLY_FILLED`, `ORDER_FILLED`, `ORDER_REJECTED`, `ORDER_CANCELLED`, `ORDER_MODIFIED`, `TRADE`, `POSITION`.

### 3.4 Input sources / source intake

Implemented:
- source Route A binding in external-source settings (non-secret: sourceId, sourceType, ownerSubLogin, strategy allowlist, execution defaults);
- signed provider webhook `POST /api/external-sources/:id/webhook` (SHARED_SECRET or HMAC);
- provider poll (`POST /api/route-a/sources/:sourceId/poll` + background poller) using existing provider adapters;
- source-event ledger, duplicate handling, replay, sanitized payload storage;
- Aalap adapter path and generic HTTP adapter path wired to Route A producer;
- **labelled PAPER test source** `POST /api/route-a/test-source/events` for pipeline validation only (not a real connector).

Current source-owner status:

| Source | Status | Needed to connect |
|---|---|---|
| Aalap Call | **CONFIG_ONLY** (adapter implemented; real credentials/handshake missing) | Aalap base URL/credentials in sealed vault, `X-Webhook-Secret`/webhook handshake, PAPER endpoint confirmation, mapped template/strategy, source/owner binding; polled EXIT needs explicit leg/execution fields |
| Stock Options | **BLOCKED_OWNER** | Owner, API/webhook/feed contract, auth/signature spec, sample payloads, instrument/token/execution fields, credentials, catalog/allowlist |
| Spread Watch | **BLOCKED_OWNER** | Same as above |
| Delta Screener | **BLOCKED_OWNER** | Same as above |
| Other screeners / manual / PAPER test | Declarative HTTP intake scaffolding / manual/test source only | Named provider contract/endpoints/mapping/credentials; test source is not real connector |

**SF-01 remains OPEN** until real source connectors and PAPER evidence exist; PAPER test source cannot close SF-01.

### 3.5 Strategy Factory Route A feature flags (must stay OFF until PAPER sign-off)

- `ROUTE_A_ENV=DISABLED` (must be `PAPER` to enable)
- `ROUTE_A_PAPER_ONLY=true`
- `ROUTE_A_CONTRACT_STATUS=TBD` (must reach `SIGNED`/`PAPER_APPROVED` by owner)
- `ROUTE_A_CANONICAL_PUSH_ENABLED=false`
- `ROUTE_A_SIGNAL_FEED_ENABLED=false`
- `ROUTE_A_SOURCE_INTAKE_ENABLED=false`
- `ROUTE_A_RETURN_CALLBACK_ENABLED=false`
- `ROUTE_A_RECONCILIATION_ENABLED=false`
- `ROUTE_A_PAPER_STRATEGY_ALLOWLIST=""`
- `ROUTE_A_SOURCE_IDS=""`
- `ROUTE_A_DEFAULT_OWNER_SUB_LOGIN=""`
- `ROUTE_A_RETURN_CALLBACK_SECRET` (absent)
- `ROUTE_A_PAPER_SIGNOFF_REF=""`

Current preflight blockers:
```text
ROUTE_A_FLAGS_NOT_ALL_ENABLED
ROUTE_A_CONTRACT_NOT_SIGNED (status TBD)
ROUTE_A_PAPER_STRATEGY_ALLOWLIST_EMPTY
ROUTE_A_SOURCE_IDS_EMPTY
ROUTE_A_RETURN_CALLBACK_SECRET_MISSING
ROUTE_A_PAPER_SIGNOFF_MISSING
```

---

## 4. Contract summary to align against

### 4.1 Service authentication (both directions)

Canonical string:
```text
METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce
```
Headers:
```text
X-Service-Id: strategy-factory        # SF -> Kuber Alpha
X-Service-Id: kuber-alpha              # Kuber Alpha -> SF callback
X-Service-Timestamp: <unix seconds>
X-Service-Nonce: <unique nonce>
X-Service-Signature: <hex HMAC-SHA256>
Idempotency-Key: <stable key>          # Route A signal POST
```
Rules: raw request body bytes must match exactly; timestamp tolerance 300 s (configurable); nonce single-use/replay-protected; HTTPS required outside local loopback; no JWT fallback for service endpoints.

### 4.2 Route A signal request envelope (SF → Main Kuber Alpha)

`POST /api/v2/route-a/signals` — JSON UTF-8, max 64 KB; required fields (RC1 draft):

```json
{
  "schemaVersion": "1.0",
  "signalId": "SF-SIG-<unique>",
  "idempotencyKey": "<stable per logical signal>",
  "correlationId": "<uuid>",
  "externalStrategyId": "SF-STRAT-...",
  "canonicalStrategyId": "STR-xxxxxx-Kxx-yy",
  "externalStrategyVersion": "1.0.0",
  "configVersion": 1,
  "ownerSubLogin": "Kxx-yy",
  "sourceId": "SRC-...",
  "sourceType": "AALAP_CALL | STOCK_OPTIONS | SPREAD_WATCH | DELTA_SCREENER | SCREENER | MANUAL | OTHER",
  "generatedAtUtc": "2027-01-01T00:00:00Z",
  "signal": {
    "signalType": "ENTRY | EXIT | ADJUSTMENT | SQUARE_OFF",
    "side": "BUY | SELL",
    "exchange": "NSE | BSE",
    "segment": "FO | CM | CD | MCX",
    "symbol": "...",
    "token": "...",
    "quantity": 0,
    "orderType": "LIMIT | MARKET | SL | SL-M",
    "product": "NRML | MIS | CNC",
    "validity": "DAY | IOC",
    "price": 0,
    "triggerPrice": 0,
    "legId": "optional"
  },
  "strategyContext": {
    "strategyName": "...",
    "signalReason": "...",
    "ruleReference": "optional"
  }
}
```

Rules: SF never sends Vega StrategySet IDs, broker credentials, secrets, or direct execution orders. Main Kuber Alpha resolves customer/rulebook/risk/Vega mapping from canonical strategy/owner/source. Only approved + canonically mapped strategies emit signals.

Expected responses:
- `202` accepted: envelope with `data.signalId`, `data.routeARequestId`, `data.status="ACCEPTED|PENDING"`, `data.idempotentReplay`, `data.correlationId`;
- `200` idempotent replay (`idempotentReplay:true`);
- `400/401/403/409/422/429/503/504` per RC1 error catalogue (`INVALID_SIGNAL_REQUEST`, `AUTH_FAILED`, `SIGNATURE_INVALID`, `NONCE_REPLAY`, `TIMESTAMP_INVALID`, `OWNER_SUBLOGIN_*`, `SOURCE_*`, `STRATEGY_NOT_REGISTERED`, `STRATEGY_NOT_MAPPED`, `STRATEGY_INACTIVE`, `STRATEGY_OWNERSHIP_MISMATCH`, `IDEMPOTENCY_CONFLICT`, `SIGNAL_NOT_FOUND`, `RATE_LIMITED`, `ROUTE_A_UNAVAILABLE`, downstream `RULEBOOK_REJECTED`, `RISK_REJECTED`, `RMS_REJECTED`, `RISK_SENTINEL_BLOCKED`, `RISK_GOVERNANCE_BLOCKED`, `KILL_SWITCH_ACTIVE`, `VEGA_READINESS_BLOCKED`, `VEGA_REJECTED`, `VEGA_UNAVAILABLE`).

`202` means intake accepted, **not executed**; downstream outcomes must arrive via return events/status.

### 4.3 Return-event envelope (Main Kuber Alpha → SF callback)

`POST /api/integration/kuber-alpha/route-a/return-events`

```json
{
  "schemaVersion": "1.0",
  "eventId": "<unique>",
  "eventType": "SIGNAL_ACCEPTED | SIGNAL_REJECTED | ORDER_ACKNOWLEDGED | ORDER_PARTIALLY_FILLED | ORDER_FILLED | ORDER_REJECTED | ORDER_CANCELLED | ORDER_MODIFIED | TRADE | POSITION",
  "sequence": 1,
  "occurredAtUtc": "2027-01-01T00:00:00Z",
  "correlationId": "<uuid>",
  "signalId": "SF-SIG-...",
  "routeARequestId": "...",
  "externalStrategyId": "...",
  "canonicalStrategyId": "STR-xxxxxx-Kxx-yy",
  "ownerSubLogin": "Kxx-yy",
  "sourceId": "SRC-...",
  "clientOrderId": "...",
  "vegaOrderId": "...",
  "tradeId": "...",
  "status": "...",
  "filledQuantity": 0,
  "averagePrice": 0,
  "reasonCode": "...",
  "reasonMessage": "...",
  "position": {}
}
```

SF handles at-least-once delivery: dedupe by `eventId`; monotonic sequence per signal/order; ignore stale; flag gaps; unknown/mismatched signals go to sanitized dead-letter/alert; only read-only feedback is applied. No trading/order UI or actions exist in SF.

### 4.4 Status / reconciliation pull

`GET /api/v2/route-a/signals/{signalId}/status` signed with service HMAC (same headers/signing). SF uses this to resolve unknown outcomes and reconcile emitted signals vs Kuber status; no duplicate signal/order or direct Vega fallback is permitted.

---

## 5. Required from Kuber Alpha — PAPER test inputs (blocking)

Please provide/confirm the following for the **PAPER test environment only**. Do **not** send secrets in this Markdown file or tracked repo; use the approved sealed channel/vault and record non-secret references here.

| ID | Required from Kuber Alpha / owners | Acceptance evidence |
|---|---|---|
| **E1** | **PAPER S6 push enablement + PO-9 service principal**: `StrategyFactory:PushEnabled=true` in PAPER, service principal ID `strategy-factory`, shared service secret provisioned/rotated, service auth accepted, `GET /api/v2/strategy-factory/health` 200 signed; test `ownerSubLogin` (`Kxx-yy`) and test `sourceId` | Signed health/status 200 response evidence + service principal reference; no secret values in evidence |
| **E2** | **Main Kuber Alpha Route A RC1 endpoints deployed in PAPER** per RC1: `POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`; PAPER base URL/TLS reachability; return-event delivery enabled | Endpoint URLs, deployment confirmation, read-only health/status probe; current local Kuber Alpha source has **no Route A endpoints** |
| **E3** | **Owner/Sub Login + source mapping rules**: exact `ownerSubLogin` convention, `externalStrategyId` convention (SF proposes stable `SF-STRAT-<uuid>`), `sourceId` assignment, which of the existing 27 strategies / 72 definitions are mapped for PAPER; how `externalStrategyId → canonical STR-...` is confirmed | Written mapping table/selection and Kuber confirmation; SF will not self-assert another customer's identity or auto-map silently |
| **E4** | **Real source owner inputs** (for SF-01 closure, separate from test source): Aalap Call credentials/base URL/webhook secret or PAPER endpoint/handshake + exit execution fields; Stock Options / Spread Watch / Delta Screener APIs/webhooks/contracts/sample payloads/auth/credentials/execution fields via source owners | Sealed credentials delivered separately; non-secret contract/sample evidence; owner sign-off; if unavailable, keep each recorded `BLOCKED_OWNER` |
| **E5** | **PAPER test strategy + expected outcomes**: at least one approved Strategy Factory strategy (or selected set from 27 READY strategies) with expected Rulebook/Risk/Vega PAPER outcomes, canonical strategy ID mapping, source event example / sourceId, and expected return-event sequence | Written selection + expected outcome matrix; no strategy activation is to be performed by SF |
| **E6** | **Formal RC1 acceptance / `PAPER_APPROVED`**: signed contract acceptance / change log and explicit permission to set SF `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED` and enable PAPER flags for the allowlisted test; confirm approval mapping (`PAPER_APPROVED`/`LIVE_APPROVED` → S6 `APPROVED`; `BLOCKED` → `REJECTED`; else `PENDING`) and `definitionSha256` scope | Written sign-off reference/file; SF will not self-set status to SIGNED/PAPER_APPROVED |
| **E7** | **Callback auth + network**: dedicated callback secret/key choice for `X-Service-Id: kuber-alpha`, callback URL reachability/allowlist from Kuber Alpha to SF, timestamp/nonce expectations, event retry/sequence policy; callback secret delivered sealed | Confirmation + network allowlist; callback secret stored only in SF environment/vault; no secret in repo/logs |
| **E8** | **Kuber identity/Vega PAPER mapping**: confirm explicit operator allocation for canonical strategy/owner/source and Vega B-1 mapping for PAPER; no legacy fallback | Mapping confirmation for selected test strategy; no production/live credentials shared with SF |

**Currently open in local preflight:** all E1–E8 are OPEN. `route-a:paper-preflight` returns `readyForPaperE2E:false` with blockers: flags not enabled, contract status TBD, allowlist empty, source IDs empty, callback secret missing, PAPER sign-off missing.

---

## 6. Questions / confirmations requested from Kuber Alpha

1. Confirm deployed PAPER base URL and that Main Kuber Alpha Route A endpoints are implemented/deployed (currently absent in local Kuber Alpha source).
2. Confirm S6 PAPER push flag/PO-9 service principal and the exact service secret/key rotation procedure; previous local signed S6 health returned 401.
3. Confirm `externalStrategyId` convention (`SF-STRAT-<uuid>` proposed), `ownerSubLogin` mapping, `sourceId` assignment, and which 27 strategy/72 definitions are in scope for the first PAPER test.
4. Confirm approval mapping to S6 `approvalStatus` and `approvalEvidenceRef` format; confirm whether `definitionSha256` hashes canonical definition object only or full envelope (SF currently follows S6 contract; alignment required before PAPER).
5. Confirm return callback secret/key ID and callback allowlist, plus timestamp units/tolerance and event delivery retry expectations.
6. Confirm expected response/error catalogue behavior (especially 409 idempotency conflict, 422 business reject, 503/timeout unknown → status reconciliation).
7. Provide source-owner contacts/contracts for Aalap Call, Stock Options, Spread Watch, Delta Screener or explicitly record them as blockers for SF-01.
8. Confirm whether the first PAPER test is **theoretical/contract sign-off then PAPER allowlisted test strategy only**; production/live activation remains separately gated (Gate 4 NOT SIGNED).

---

## 7. What Strategy Factory will do after receiving inputs

1. Record non-secret references (never secrets) and contract sign-off; update `docs/route-a/CONTRACT_V1_RC1_RESPONSE.md` / evidence as needed.
2. Set PAPER-only flags in ignored local env for the allowlisted strategy/source only (never production; production refusal remains enforced):
   - `ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED`,
   - allowlist/source IDs/owner Sub Login/callback secret via sealed environment/vault,
   - enable canonical push, signal feed, source intake, return callback, reconciliation as required.
3. Run PAPER E2E positive and failure drills (see §10), capture redacted evidence (correlation IDs, signal/status/return samples, mapping and callback/replay/reconciliation evidence).
4. Update finding status only against closure criteria; keep Gate 4/live not authorized until separate sign-off.

**Security:** Never write passwords, service secrets, callback keys, x-bypass values or provider credentials into this document, docs, Git, tickets or logs. Use the sealed channel/vault and record only reference IDs/`hasSecret` booleans.

---

## 8. What is still considered pending / not complete

| Item | Status |
|---|---|
| Strategy Factory Route A code/tests/UI/docs | Internal code-complete (draft; uncommitted on `feature/route-a-alignment`; local tests passing) |
| Commit branch / PR with small commits | **Pending** — changes currently uncommitted/untracked |
| PAPER E2E (Sprint 8 / WP6) | **Not started — blocked** on E1–E8 |
| Findings SF-01 / SF-02 / SF-03 / SF-04 / ADM-03 / MKA-03 / RET-02 | **OPEN / PARTIAL — none closed** |
| Real source connectors (Aalap/Stock Options/Spread Watch/Delta Screener) | **Pending / owner-blocked**; PAPER test source is test-only |
| Formal completion report/signatures/owner | **Draft — owner TBD; no signatures** |
| Gate 4 / production / live trading | **NOT SIGNED / NOT AUTHORIZED** |

---

## 9. PAPER test entry criteria ("theoretical OK → test")

Strategy Factory will consider the route ready to start PAPER testing when all of the following are true:

- [ ] E1–E8 inputs supplied and written PAPER sign-off reference recorded.
- [ ] Main Kuber Alpha Route A endpoints deployed in PAPER and reachable.
- [ ] S6 signed health/status works with PAPER service principal.
- [ ] At least one SF test strategy is approved, canonically mapped and PAPER-activated/registered in Kuber Alpha per Kuber four-eyes process; `ownerSubLogin` + `sourceId` confirmed.
- [ ] Callback URL/secret/allowlist confirmed.
- [ ] SF PAPER test source event (or approved real source event) produces an eligible Route A signal request.
- [ ] No production/live flags or credentials are used; Gate 4 remains unsigned.

---

## 10. PAPER test matrix requested for execution

### Positive path
1. Source event (labelled PAPER test source or approved real source) → SF intake/evaluation/eligibility → `RouteASignalOutbox` → signed `POST /api/v2/route-a/signals`.
2. Main Kuber Alpha accepts (`202`/`200` replay) and forwards through common Middleware Rulebook/Risk/MOP/Vega PAPER.
3. Downstream return events delivered to `POST /api/integration/kuber-alpha/route-a/return-events` (signed, raw-body HMAC).
4. SF read-only feedback + status reconciliation reflects accepted/order/trade/position outcomes; no duplicate signal/order and no direct execution path.

### Failure drills
- unapproved strategy / unmapped strategy / inactive strategy;
- invalid `ownerSubLogin` / `sourceId` / source ownership mismatch;
- idempotency conflict (same key + different body → 409);
- Main Kuber Alpha timeout/503/504 with unknown outcome → status query/reconciliation, no new signal and no fallback;
- downstream Rulebook/Risk/RMS rejection return event;
- callback duplicate/replay/out-of-order/gap/unknown signal, bad signature/timestamp/nonce;
- verify no direct Vega/broker/order path exists in Strategy Factory.

### Evidence to capture
Redacted request/response and callback samples, correlation IDs, canonical mapping (`externalStrategyId` → `STR-...`), status/reconciliation outputs, source/owner mapping, failure-drill results, and explicit no-live/no-production confirmation.

---

## 11. Contact / decision requested

Please review and respond with:
1. Confirmation of Kuber Alpha owner/contact for Route A and PAPER test window.
2. E1–E8 inputs/confirmations (non-secret details in reply; secrets via sealed channel/vault).
3. Confirmation of the theoretical/contract sign-off and selected PAPER test strategy/source.
4. Any changes required to RC1 payload/response/error semantics before PAPER.

**Safety statement:** Strategy Factory has not activated any strategy, placed any order, performed live trading, or bypassed Main Kuber Alpha/common Middleware. Current Route A flags are OFF, PAPER-only guards are enforced, and Gate 4 remains **NOT SIGNED**.
