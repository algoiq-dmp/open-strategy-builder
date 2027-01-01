# Route A Contract v1.0-RC1 — Response, Assumptions & Owner Questions

**Date:** 01 Jan 2027 (Sprint 10 documentation closeout; reconstructed from implemented contract code/tests and Sprint 7 evidence)
**Route A contract status:** `TBD` (not signed; code never self-sets `SIGNED`/`PAPER_APPROVED`)
**Scope:** Strategy Factory (SF) side interpretation of the RC1 draft contract for Main Kuber Alpha S6 canonical push, Route A signal publication/status, signed return events and source intake.
**Important:** This is a response document with **assumptions and open questions**, not a signed contract. Every assumption marked *confirm* requires the Main Kuber Alpha/Kuber owner's written confirmation before PAPER E2E. Redacted local-mock samples are in `evidence/REDACTED_REQUEST_RESPONSE_SAMPLES.md`.

---

## 1. Shared service authentication

**Implemented (SF):**
- Canonical string: `METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce`
- Signature: `hex(HMAC-SHA256(secret, canonical))`
- Outbound headers: `X-Service-Id: strategy-factory`, `X-Service-Timestamp` (unix seconds), `X-Service-Nonce` (unique), `X-Service-Signature`
- Inbound return callback: `X-Service-Id: kuber-alpha` required; accepts dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` or fallback to `KUBER_ALPHA_SERVICE_SECRET`; timestamp tolerance `ROUTE_A_CALLBACK_TOLERANCE_SECONDS` default 300 s; nonce stored single-use in `IdempotencyRecord` scope `route-a-return-nonce` with expiry = tolerance window; timing-safe comparison.
- No JWT fallback for Route A S6/Route A outbound. Errors: missing/invalid/tampered → 401; nonce replay → 401 `NONCE_REPLAY`; expired timestamp → 401 `TIMESTAMP_INVALID`; missing callback secret config → 503.

**Questions / confirm:**
- **Q-01** Confirm the canonical string includes the full request path (e.g. `/api/v2/strategy-factory/strategies` and `/api/integration/kuber-alpha/route-a/return-events`), excludes query strings, uses exact raw body bytes and unix-seconds timestamp. (SF status GET excludes query from signature path per implemented tests.)
- **Q-02** Confirm inbound callback service id `kuber-alpha`, nonce uniqueness expectations/retention, and whether a dedicated callback secret (`ROUTE_A_RETURN_CALLBACK_SECRET`) is required or shared service secret fallback is allowed for PAPER. **Resolved in principle (Kuber response 01 Jan 2027):** `kuber-alpha`; nonce replay protection on SF side; dedicated `RouteA:CallbackSecret` preferred and shared `ServiceAuth:Secret` allowed as PAPER fallback; final E7 secret/callback URL/allowlist delivery via sealed channel still pending.

---

## 2. S6 canonical strategy push (Main Kuber Alpha S6)

**Implemented (SF):**
- Endpoints used (frozen paths): `POST /api/v2/strategy-factory/strategies` (new), `PUT /api/v2/strategy-factory/strategies/{externalStrategyId}` (update with matching body ID), `GET /api/v2/strategy-factory/strategies/{externalStrategyId}/status` (refresh; query `ownerSubLogin` excluded from signature path), `GET /api/v2/strategy-factory/health`.
- Strict root payload keys: `externalStrategyId`, `name`, `version`, `ownerSubLogin`, `originModule: STRATEGY_FACTORY`, optional `sourceId`, `approvalStatus`, `approvalEvidenceRef`, `canonicalDefinition`, `definitionSha256`, `effectiveFromUtc`, optional `notes`.
- Approval mapping currently assumed: latest current-hash `StrategyReleaseApproval` `PAPER_APPROVED` or `LIVE_APPROVED` → `APPROVED`; `BLOCKED` → `REJECTED`; otherwise `PENDING`. Approval evidence ref from approval/report id. Unapproved strategies are never pushed as APPROVED.
- `externalStrategyId` convention assumed: `SF-STRAT-<strategyId>` (stable; cannot change after `canonicalStrategyId` assigned).
- `definitionSha256` assumed over canonical JSON of `definition` produced by the canonical exporter; payload includes sorted/stable canonical envelope.
- Ack parsing accepts `status`/`data.status` values `ACCEPTED`/`PENDING`/`REJECTED` (HTTP 2xx), `canonicalStrategyId`, `configVersion`, `status=REGISTERED_INACTIVE`, `idempotentReplay`, `reasonCode`/`reasons`, `reasonMessage`.
- Error mapping: `STRATEGY_FACTORY_PUSH_DISABLED` 503, auth 401/403/`STRATEGY_FACTORY_SERVICE_AUTH_REQUIRED`, `EXTERNAL_VERSION_CONFLICT`, `SOURCE_MISMATCH`, `SOURCE_NOT_FOUND`/`SOURCE_NOT_ACTIVE`, `STRATEGY_FACTORY_SCHEMA_INVALID`, 409 race; retry/backoff for 429/5xx; no automatic activation/deploy.
- Legacy `/api/v1/strategy-imports` sync remains separate/untouched; canonical push uses `RouteA*` tables only.

**Questions / confirm:**
- **Q-03** Confirm approval status mapping (does Kuber expect `APPROVED` only for PAPER_APPROVED/LIVE_APPROVED? Should `PENDING`/`REJECTED` definitions be pushed at all? Confirm `approvalEvidenceRef` format).
- **Q-04** Confirm exact `definitionSha256` scope/canonicalisation (entire `definition` object only? sorted keys? UTF-8? relation to Kuber fingerprint). **Partially resolved (Kuber response):** `definitionSha256` is 64 hex as provided; Kuber fingerprint is `version|definitionSha256|canonicalDefinition`; exact canonical-definition scope still to align with owner before PAPER (E6).
- **Q-05** Confirm `externalStrategyId` convention `SF-STRAT-<strategyId>` and immutability rule after first canonical mapping; confirm ownerSubLogin regex `^K[0-9]{2}-[0-9]{2}$` and sourceId treatment for null/blank.
- **Q-06** Confirm S6 ACK/status response field names/casing and `REGISTERED_INACTIVE` status semantics; confirm `PushEnabled=true` + service principal expectations for PAPER (E1).
- **Q-07** Confirm PAPER S6 base URL, health/status verification procedure and rate limits/timeouts for push; whether `Idempotency-Key` header is also required on S6 push (SF currently signs payload/retries idempotently via unique outbox logical key; confirm if header needed).

---

## 3. Route A signal request / status contract (RC1-draft v1.0)

**Implemented (SF):**
- Frozen paths: `POST /api/v2/route-a/signals`; `GET /api/v2/route-a/signals/{signalId}/status`.
- Headers: Service auth `X-Service-*`; `Idempotency-Key` = stable signal idempotency key; `X-Correlation-Id` = signal correlation id.
- Request root (strict; unknown/secret/oversize fields rejected; max 64 KB):
  `schemaVersion:'1.0'`, `signalId` (`SF-SIG-...`), `idempotencyKey`, `correlationId` (UUID), `externalStrategyId`, `canonicalStrategyId` (`STR-...`), `externalStrategyVersion`, `configVersion`, `ownerSubLogin`, `sourceId`, `sourceType` enum (`AALAP_CALL|STOCK_OPTIONS|SPREAD_WATCH|DELTA_SCREENER|SCREENER|MANUAL|OTHER`), `generatedAtUtc`, `signal` (`signalType` `ENTRY|EXIT|ADJUSTMENT|SQUARE_OFF`; `side` `BUY|SELL`; `exchange` `NSE|BSE`; `segment` `FO|CM|CD|MCX`; `symbol`; `token` (positive Int64 numeric string/integer only; aligned with Kuber Alpha `ParseToken`, canonical decimal digits); `quantity>0`; `orderType` `LIMIT|MARKET|SL|SL-M`; `product` `NRML|MIS|CNC`; `validity` `DAY|IOC`; optional `price`/`triggerPrice`/`legId`), `strategyContext` (`strategyName`, `signalReason`, optional `ruleReference`).
- Forbidden fields include passwords/secrets/api keys/tokens/credentials/broker account/Vega IDs/authorization/cookie; SF never sends Vega IDs or credentials.
- Eligibility gate before outbox: current-hash approval, canonical mapping with `canonicalStrategyId`, owner mapping, source mapping/active, PAPER allowlist when configured. Fail closed (`ROUTE_A_APPROVAL_REQUIRED`, `ROUTE_A_MAPPING_REQUIRED`, `ROUTE_A_CANONICAL_MAPPING_REQUIRED`, `ROUTE_A_SOURCE_REQUIRED`, `ROUTE_A_SOURCE_NOT_ACTIVE`, `ROUTE_A_STRATEGY_NOT_ALLOWLISTED`, mismatch codes, etc.).
- Outcome handling (local mock verified):
  - 202/200 accepted/pending/replay ACK (`status`, `routeARequestId`, `idempotentReplay`, `reasonCode`, `reasonMessage`) → outbox `ACCEPTED`/`PENDING_MAIN`; pending/accepted is never treated as executed.
  - 400/401/403/409/422 permanent → `REJECTED` with error code/message, no retry loop.
  - 429/5xx retryable → `FAILED` with capped exponential backoff + dead-letter after max attempts (5).
  - Timeout/503/no usable ACK → `UNKNOWN`; signed status query with same `signalId`/`idempotencyKey`; no new signal/key; no direct Middleware/Vega fallback. Status `SIGNAL_NOT_FOUND` (404 or `found:false`) for accepted/pending local row → mismatch flagged, local status not silently overwritten.
- Status query parses `found`, `status`/`mainStatus`, `routeARequestId`, `reasonCode`, `reasonMessage`; status mapping `ACCEPTED`, `PENDING|QUEUED` → `PENDING_MAIN`, `REJECTED|DENIED|FAILED` → `REJECTED`.

**Questions / confirm:**
- **Q-08** Confirm request schema/enums/paths above match the RC1 contract, including `Idempotency-Key` header value = body `idempotencyKey`, `X-Correlation-Id` = body `correlationId`, and 64 KB limit.
- **Q-09** Confirm signal/status response shapes (`status`, `routeARequestId`, `found`, `reasonCode`, `reasonMessage`, `idempotentReplay`) and exact HTTP codes for business rejects / idempotency conflict / rate limit.
- **Q-10** Confirm whether `GET status` returns 404 with `SIGNAL_NOT_FOUND` or 200 `{found:false}` for unknown signals, and expected terminal statuses. **Resolved (Kuber response):** unknown status returns HTTP **404 `SIGNAL_NOT_FOUND`** (not 200 `{found:false}`); SF handles 404 as remote not-found for UNKNOWN requeue and as mismatch for accepted/pending reconciliation without overwriting local status.
- **Q-11** Confirm retry/timeout guidance (10 s timeout, max attempts/backoff) and rate-limit headers/limits; confirm no retry on 4xx except 429.
- **Q-12** Confirm `sourceType` mapping/required fields for each source, especially EXIT/ADJUSTMENT/SQUARE_OFF legs/execution fields (polled Aalap EXIT rows lacking legs are currently held honestly).

---

## 4. Signed return-event callback contract (RC1-draft v1.0)

**Implemented (SF):**
- Frozen path: `POST /api/integration/kuber-alpha/route-a/return-events` (`@Public`, raw body, dedicated webhook throttle bucket, no cookie/JWT/CSRF requirement).
- Required headers: `X-Service-Id: kuber-alpha`, `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature` over exact raw body/path. Optional consistency headers `X-Service-Event-Id`, `X-Service-Event-Type` must match envelope if supplied (`ROUTE_A_RETURN_HEADER_MISMATCH` 400).
- Envelope v1.0 required: `schemaVersion:'1.0'`, `eventId` (<=160), `eventType` in `SIGNAL_ACCEPTED|SIGNAL_REJECTED|ORDER_ACKNOWLEDGED|ORDER_PARTIALLY_FILLED|ORDER_FILLED|ORDER_REJECTED|ORDER_CANCELLED|ORDER_MODIFIED|TRADE|POSITION`, integer `sequence>=1`, valid ISO `occurredAtUtc`, `signalId`; optional typed fields `correlationId`, `routeARequestId`, `externalStrategyId`, `canonicalStrategyId`, `ownerSubLogin` (`Kxx-yy`), `sourceId`, `clientOrderId`, `vegaOrderId`, `tradeId`, `status`, `filledQuantity>=0`, `averagePrice>=0`, `reasonCode`, `reasonMessage`, `position` object.
- Processing:
  - Dedupe by `eventId` → duplicate ack `{accepted:true, applied:false, duplicate:true, processingStatus:<existing>}`, no reapply.
  - Unknown `signalId` → stored `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_NOT_FOUND`; ack 200 applied false (no retry storm).
  - Mismatched strategy/canonical/owner/source/routeARequestId vs emitted outbox → `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_MISMATCH:<fields>`.
  - Sequence scope `(signalId, clientOrderId)` (null clientOrderId for signal-level/trade/position events; explicit clientOrderId for order events): `sequence<=last` → stored `STALE`; `sequence>last+1` → stored `GAP` (no feedback change; reconcile/status query resolves); next expected → `APPLIED`.
  - Read-only feedback only (no execution/order/position writes): `SIGNAL_ACCEPTED` updates outbox status/`acceptedAt`/`routeARequestId`; `SIGNAL_REJECTED` updates rejected status/reason; all `ORDER_*`/`TRADE`/`POSITION` update `latestReturnStatus`, `lastReturnSequence`, `latestReturnAt`, `returnFeedback`, optional `filledQuantity`/`averagePrice`.
  - Sanitized payload stored (`sanitizeSourcePayload`) with secret-like keys removed.
- Ack shape: `{accepted:true, applied, duplicate, processingStatus, eventId, signalId, outboxId?, eventType?, sequence?, rejectionReason?}` (HTTP 200 even for APPLIED/DUPLICATE/STALE/GAP/DEAD_LETTER); auth/validation errors 401/400; flag OFF 503.

**Questions / confirm:**
- **Q-13** Confirm Kuber will send all 10 event types with the envelope fields above, especially `clientOrderId` on ORDER_* events, `signalId` always populated, `correlationId` preserved, `sequence` monotonic per `(signalId, clientOrderId)` starting at 1. **Partially resolved (Kuber response):** Kuber currently emits `SIGNAL_REJECTED`, `ORDER_ACKNOWLEDGED`, `ORDER_PARTIALLY_FILLED`, `ORDER_FILLED`, `ORDER_REJECTED`, `ORDER_CANCELLED`, `ORDER_MODIFIED`; it does **not** currently emit separate `SIGNAL_ACCEPTED`, `TRADE`, or `POSITION`. SF treats synchronous `202 ACCEPTED`/`200 replay` as acceptance and does not require those event types; it remains able to validate/apply all 10 if added later.
- **Q-14** Confirm status strings and `filledQuantity` semantics (units: lots vs quantity; cumulative vs incremental), `averagePrice` precision, `position` schema expectations.
- **Q-15** Confirm retry/at-least-once delivery expectations for callback (duplicate eventId/delivery), signature header names, raw-body exactness, optional `X-Service-Event-*` headers, and expected ack handling (2xx retry stop).
- **Q-16** Confirm behavior for `GAP` events: whether Kuber will resend missing sequence/event or rely on SF status reconciliation; confirm no expectation for SF to auto-synthesize missing events.

---

## 5. Source intake & labelled PAPER test source

**Implemented (SF):**
- Per-source non-secret `settings.routeA`: `enabled`, `sourceId`, `sourceType`, optional `ownerSubLogin`, `strategyAllowlist`, `paperTestSource`, `pollingEnabled`, `executionDefaults {exchange,segment,orderType,product,validity}`; `GET/PUT /api/external-sources/:id/route-a`.
- Signed provider webhook `POST /api/external-sources/:id/webhook` (`@Public`, raw body, dedicated webhook throttle bucket): SHARED_SECRET `X-Webhook-Secret` (Aalap profile default) or HMAC `<timestamp>.<rawBody>`; sealed vault `credentials.webhookSecret`; optional timestamp/IP allowlist; rejects invalid/missing secrets without storing events.
- Poll `POST /api/route-a/sources/:sourceId/poll` + background poller for enabled sources with `pollingEnabled=true` (uses existing provider adapters: `AalapProviderAdapter` or declarative `HttpProviderAdapter`).
- Source event ledger `RouteASourceEvent` unique `(sourceId,eventKey)`; `EMITTED`/`HELD` + reasons; replay `POST /api/route-a/source-events/:id/replay`.
- Labelled PAPER test source `POST /api/route-a/test-source/events` (`testOnly:true`, `ruleReference=PAPER_TEST_SOURCE`, requires non-empty allowlist; **not a real connector**, does not close SF-01).

**Questions / confirm:**
- **Q-17** Confirm Aalap PAPER credentials/base URL/webhook handshake (`STRATEGY_ENTRY`, `X-Webhook-Secret`) and whether `NFO` exchange maps to `NSE` (SF normalises NFO→NSE/BFO→BSE) in PAPER.
- **Q-18** Confirm required source event fields for ENTRY/EXIT/ADJUSTMENT (legs/tokens/order params/execution fields) for each source owner: Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners.
- **Q-19** Confirm whether labelled PAPER test source may be used for pipeline validation while real source credentials are pending, with SF-01 remaining OPEN.

---

## 6. Reconciliation

**Implemented (SF):**
- `POST /api/route-a/signals/reconcile`, `POST /api/route-a/signals/:id/reconcile`, `POST /api/route-a/returns/reconcile`; background reconciliation worker starts only when `ROUTE_A_RECONCILIATION_ENABLED=true` (requires `ROUTE_A_SIGNAL_FEED_ENABLED=true`), interval `ROUTE_A_RECONCILE_INTERVAL_MS` default 60 s.
- Signed status queries only; compares stored outbox status vs remote status; flags mismatch (including accepted/pending local + `SIGNAL_NOT_FOUND`) without creating duplicate signals or direct fallback. `GET /api/route-a/status` reports reconciliation `enabled`/`candidates`.

**Questions / confirm:**
- **Q-20** Confirm reconciliation cadence/expectations for PAPER, how Main Kuber Alpha treats repeated status queries, and expected handling of mismatches (manual operator triage vs auto-resend — SF currently flags, never duplicates).

---

## 7. Error catalogue (implemented codes to align with Kuber)

Examples: `ROUTE_A_*_DISABLED` 503; callback disable 503; `AUTH_FAILED`, `SIGNATURE_INVALID`, `TIMESTAMP_INVALID`, `NONCE_REPLAY` 401; `ROUTE_A_RETURN_INVALID_JSON`, `ROUTE_A_RETURN_CONTRACT_INVALID`, `ROUTE_A_RETURN_HEADER_MISMATCH` 400; return statuses `DEAD_LETTER` (`ROUTE_A_RETURN_SIGNAL_NOT_FOUND`, `ROUTE_A_RETURN_SIGNAL_MISMATCH:<fields>`), `STALE`, `GAP`; source holds `ROUTE_A_SOURCE_*`; eligibility `ROUTE_A_APPROVAL_REQUIRED`, `ROUTE_A_MAPPING_REQUIRED`, `ROUTE_A_OWNER_MAPPING_REQUIRED`, `ROUTE_A_OWNER_MISMATCH`, `ROUTE_A_CANONICAL_MAPPING_REQUIRED`, `ROUTE_A_EXTERNAL_STRATEGY_MISMATCH`, `ROUTE_A_CANONICAL_STRATEGY_MISMATCH`, `ROUTE_A_CONFIG_VERSION_REQUIRED`, `ROUTE_A_VERSION_MISMATCH`, `ROUTE_A_SOURCE_REQUIRED`, `ROUTE_A_SOURCE_MAPPING_REQUIRED`, `ROUTE_A_SOURCE_MISMATCH`, `ROUTE_A_SOURCE_NOT_ACTIVE`, `ROUTE_A_STRATEGY_NOT_ALLOWLISTED`.

**Question:** **Q-21** Confirm corresponding Main Kuber Alpha error codes/HTTP statuses so SF mapping can be aligned before PAPER. **Aligned (Kuber response §3 item 6):** `202` accepted (`ACCEPTED|PENDING`, `routeARequestId`, `idempotentReplay`, `correlationId`), `200` replay, `400 INVALID_SIGNAL_REQUEST`, `401 AUTH_FAILED|SIGNATURE_INVALID|TIMESTAMP_INVALID|NONCE_REPLAY`, `403 OWNER_SUBLOGIN_NOT_FOUND|OWNER_SUBLOGIN_NOT_ACTIVE|STRATEGY_OWNERSHIP_MISMATCH|SOURCE_SUB_LOGIN_MISMATCH|SOURCE_NOT_ACTIVE`, `404 SIGNAL_NOT_FOUND|SOURCE_NOT_FOUND`, `409 IDEMPOTENCY_CONFLICT`, `422 STRATEGY_NOT_REGISTERED|STRATEGY_NOT_MAPPED|STRATEGY_INACTIVE|RULEBOOK_REJECTED|RISK_REJECTED|RMS_REJECTED|RISK_SENTINEL_BLOCKED|RISK_GOVERNANCE_BLOCKED|KILL_SWITCH_ACTIVE|VEGA_READINESS_BLOCKED`, `429 RATE_LIMITED` + `Retry-After: 60`, `503 ROUTE_A_UNAVAILABLE`, `504 UNKNOWN_RECONCILIATION_REQUIRED`. SF outcome mapping matches these categories (permanent 4xx except 429; retryable 429/5xx; unknown 503/504/timeout → signed status query).

---

## 8. Sign-off status

This response is **NOT signed**. Required confirmations: Q-01…Q-21 above plus external inputs E1–E8 in `ROUTE_A_COMPLETION_REPORT.md` §9 / `SPRINT8_ENTRY_GATE_PREFLIGHT.md`. `ROUTE_A_CONTRACT_STATUS` remains `TBD`; code never self-sets `SIGNED`/`PAPER_APPROVED`. Gate 4 remains **NOT SIGNED**.

**Kuber Alpha response alignment note (01 Jan 2027):** Kuber Alpha's `KUBER_ALPHA_ROUTE_A_E1_E8_RESPONSE_2027-01-01.md` confirms Route A code paths/error semantics (including `GET status` unknown → HTTP **404 `SIGNAL_NOT_FOUND`**), the callback secret policy (`RouteA:CallbackSecret` preferred, shared `ServiceAuth:Secret` PAPER fallback allowed), and that Kuber currently emits `SIGNAL_REJECTED` + `ORDER_*` events (no separate `SIGNAL_ACCEPTED`/`TRADE`/`POSITION`; SF treats synchronous `202 ACCEPTED`/`200 replay` as acceptance). SF `signal.token` validation is now strict positive Int64 numeric-only to match Kuber Alpha `ParseToken` (also enforced at source intake). See `docs/route-a/KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md`.

### 8.1 E1–E8 current status and confirmation references (01 Jan 2027)

| ID | Status | Confirmation / evidence reference |
|---|---|---|
| E1 | **PENDING owner/external** — S6 endpoint exists in Kuber code default OFF; local signed S6 health 401 = credential/principal mismatch, not missing endpoint | Kuber response §2 E1/§4; SF preflight `sprint8-preflight.json`; PAPER flag/secret/PO-9 principal via sealed channel still required |
| E2 | **PENDING PAPER deploy** — Kuber `Ka2RouteAController`/`Ka2RouteASignalService` code implemented (RouteASignalTests 6/6) but not deployed/restarted; PAPER base URL/TLS/flags pending | Kuber response §1/§2 E2; SF `KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md` §1 |
| E3 | **PENDING owner** — `SF-STRAT-*` accepted; `ownerSubLogin=Kxx-yy`; source must be ACTIVE same-owner bound; test selection/IDs not supplied | Kuber response §2 E3/§3 item 3; `PAPER_TEST_STRATEGY_PLAN.md` selection table blank |
| E4 | **BLOCKED_OWNER** — Aalap CONFIG_ONLY; Stock Options/Spread Watch/Delta Screener BLOCKED_OWNER; test source PAPER-only not a connector | Kuber response §2 E4/§3 item 7; `SOURCE_CONNECTOR_MATRIX.md`; SF-01 remains OPEN |
| E5 | **PENDING Programme/owner** — strategy selection, expected Rulebook/Risk/Vega PAPER outcomes, strict Kuber prerequisites (Customer/canonical ACTIVE/external map/source binding/broker account/Rulebook/PAPER policy) not supplied | Kuber response §2 E5/E8; `PAPER_TEST_STRATEGY_PLAN.md`; alignment confirmation §1 item 3 |
| E6 | **PENDING owner sign-off** — `ROUTE_A_CONTRACT_STATUS=TBD`; approval mapping aligned; `definitionSha256` scope still to confirm | Kuber response §2 E6/§3 item 4; `CONTRACT_V1_RC1_RESPONSE.md` Q-03/Q-04 |
| E7 | **PENDING secure channel** — callback URL/secret/allowlist/TLS; dedicated `RouteA:CallbackSecret` recommended, shared PAPER fallback allowed; reconciliation expectations open | Kuber response §2 E7/§3 item 5; `CONTRACT_V1_GAPS.md`; SF callback supports both |
| E8 | **PENDING operator/owner** — PAPER Customer/Sub Login/broker/Vega StrategySet/Rulebook allocation for selected strategy | Kuber response §2 E8; alignment confirmation §1 item 3 |

Full tracker: `docs/route-a/CONTRACT_V1_GAPS.md`. None of E1–E8 is marked complete; all Route A flags remain OFF; Gate 4 NOT SIGNED.
