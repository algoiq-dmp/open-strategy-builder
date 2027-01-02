# Route A Alignment - Sprint 5 Implementation Report (WP4 Return-Flow Consumer, Reconciliation & Read-Only Feedback)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 5 / WP4 - signed Kuber Alpha Route A return-event callback consumer, sanitized event ledger, eventId dedupe, monotonic sequence per signal/order (stale/gap handling), signal/strategy/source read-only feedback state, return-event read APIs, reconciliation flag/background job/endpoint, additive migration + tests.
**Boundaries:** PAPER-only, all Route A flags default OFF; no activation; no orders; no direct Vega/Middleware/broker writes; return flow is **read-only feedback** only; no frontend/help UI (Sprint 6); Gate 4 NOT SIGNED.

---

## 1. Delivered

### 1.1 Return-event contract v1.0-RC1
`backend/src/modules/route-a/route-a-return.contract.ts`:
- `validateRouteAReturnEvent(input)` strict validation/normalisation:
  - required `schemaVersion:'1.0'`, `eventId` (<=160), `eventType` in `SIGNAL_ACCEPTED | SIGNAL_REJECTED | ORDER_ACKNOWLEDGED | ORDER_PARTIALLY_FILLED | ORDER_FILLED | ORDER_REJECTED | ORDER_CANCELLED | ORDER_MODIFIED | TRADE | POSITION`, integer `sequence >= 1`, valid ISO `occurredAtUtc`, `signalId`;
  - optional/typed fields: `correlationId`, `routeARequestId`, `externalStrategyId`, `canonicalStrategyId`, `ownerSubLogin` (`^K\d{2}-\d{2}$`, normalised uppercase), `sourceId`, `clientOrderId`, `vegaOrderId`, `tradeId`, `status`, finite non-negative `filledQuantity`/`averagePrice`, `reasonCode`/`reasonMessage`, `position` object;
  - returns normalized known fields (extra fields retained only in sanitized stored payload with secret keys removed).

### 1.2 Signed callback endpoint (frozen path)
`route-a-return-callback.controller.ts` + `route-a-return.service.ts`:
- `POST /api/integration/kuber-alpha/route-a/return-events` (`@Public`, raw body, dedicated webhook throttle bucket, 200 JSON ack).
- Service-auth verification over exact raw bytes:
  - requires `X-Service-Id: kuber-alpha` (case-insensitive), `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature`;
  - canonical string `POST\n/api/integration/kuber-alpha/route-a/return-events\nsha256_hex(rawBody)\ntimestamp\nnonce` using shared service-auth helper; accepts `ROUTE_A_RETURN_CALLBACK_SECRET` and/or existing `KUBER_ALPHA_SERVICE_SECRET` (timing-safe compare);
  - timestamp tolerance `ROUTE_A_CALLBACK_TOLERANCE_SECONDS` (default 300, accepts seconds/ms); malformed signature/nonce/timestamp rejected 401 (`AUTH_FAILED`, `SIGNATURE_INVALID`, `TIMESTAMP_INVALID`);
  - single-use nonce persisted in `IdempotencyRecord` scope `route-a-return-nonce`; replay → 401 `NONCE_REPLAY` (cross-worker, expires with tolerance).
- Optional header consistency: `X-Service-Event-Id` / `X-Service-Event-Type` must match envelope when supplied (`ROUTE_A_RETURN_HEADER_MISMATCH`, 400); invalid JSON 400 `ROUTE_A_RETURN_INVALID_JSON`; contract errors 400 `ROUTE_A_RETURN_CONTRACT_INVALID` with details.
- Callback disabled flag → 503 `ROUTE_A_RETURN_CALLBACK_DISABLED`.

### 1.3 Event ledger, dedupe and processing
- New `RouteAReturnEvent` model/migration (`20270104000000_route_a_return_flow`): unique `eventId`;
  event type/sequence/occurredAt/receivedAt/correlation/signal/routeARequestId/external+canonical IDs/owner/source/client/vega/trade ids/status/filledQuantity/averagePrice/reason/position/sanitizedPayload/processingStatus `APPLIED|DUPLICATE|STALE|GAP|DEAD_LETTER`/rejectionReason; indexes for `(signalId,sequence)`, `(signalId,clientOrderId)`, `processingStatus`, `receivedAt`.
- Additive `RouteASignalOutbox` feedback columns: `lastReturnSequence` (default 0), `latestReturnStatus`, `latestReturnAt`, `returnFeedback` (JSONB).
- Processing rules:
  - **duplicate eventId** → 200 `{accepted:true, applied:false, duplicate:true, processingStatus:<existing>}`; no second apply/event.
  - **unknown signal** → event stored `DEAD_LETTER` reason `ROUTE_A_RETURN_SIGNAL_NOT_FOUND`; 200 ack applied false (no retry storm; eligible for ops review).
  - **mismatched fields** (`externalStrategyId`, `canonicalStrategyId`, `ownerSubLogin`, `sourceId`, `routeARequestId`) → `DEAD_LETTER` reason `ROUTE_A_RETURN_SIGNAL_MISMATCH:<fields>`; no feedback applied.
  - **monotonic sequence per signal/order** (scope key = `signalId + clientOrderId`):
    - `sequence <= lastSequence` → stored `STALE` (`ROUTE_A_RETURN_STALE_SEQUENCE:last=…`), ack applied false, no feedback change;
    - `sequence > lastSequence + 1` → stored `GAP` (`ROUTE_A_RETURN_SEQUENCE_GAP:expected=…`), ack applied false, no feedback change; reconciliation job/status query resolves;
    - next expected sequence → `APPLIED`.
  - **applied feedback** (read-only; no execution): event stored sanitized, outbox updated atomically (transaction when available) with `lastReturnSequence = max(existing, sequence)`, `latestReturnStatus`, `latestReturnAt`, merged `returnFeedback` (eventId/eventType/sequence/occurredAtUtc/status/clientOrderId/vegaOrderId/tradeId/filledQuantity/averagePrice/reasonCode/reasonMessage/position), optional `filledQuantity`/`averagePrice`.
    - `SIGNAL_ACCEPTED` → outbox `status=ACCEPTED`, `mainStatus=ACCEPTED`, `acceptedAt` set, `routeARequestId` updated if supplied, errors cleared.
    - `SIGNAL_REJECTED` → outbox `status=REJECTED`, `mainStatus=REJECTED`, reason code/message persisted.
    - `ORDER_*`, `TRADE`, `POSITION` → read-only feedback fields only (outbox intake status unchanged; never orders/positions tables).
  - stored `sanitizedPayload` drops secret/credential fields (webhook/callback secrets never persisted/logged).

### 1.4 Read APIs and reconciliation
`route-a-return-ops.controller.ts` (JWT roles + audit where actions):
- `GET /api/route-a/return-events?limit=&signalId=&eventType=&processingStatus=` (read-only list; payload excluded from list select; no secrets) — admin/trader/analyst.
- `GET /api/route-a/return-events/:id` (by row id or eventId, detail incl. sanitized payload) — admin/trader/analyst.
- `POST /api/route-a/returns/reconcile?limit=` — admin/trader + audit; requires `ROUTE_A_RECONCILIATION_ENABLED=true` and `ROUTE_A_SIGNAL_FEED_ENABLED=true`; calls `RouteASignalDispatchService.reconcileSignals(limit)` (Sprint 3 signed `GET /api/v2/route-a/signals/{signalId}/status`, compares emitted signals, flags mismatches; no duplicate signals/direct fallback).
- Background reconciliation worker starts on module init only when `ROUTE_A_RECONCILIATION_ENABLED=true` (non-test, `ROUTE_A_WORKER_DISABLED !== 'true'`), interval `ROUTE_A_RECONCILE_INTERVAL_MS` (default 60 s); single-flight; errors logged safely.
- Config: `ROUTE_A_RETURN_CALLBACK_ENABLED` and `ROUTE_A_RECONCILIATION_ENABLED` now implemented; `ROUTE_A_RECONCILIATION_ENABLED` requires `ROUTE_A_SIGNAL_FEED_ENABLED=true`; `ROUTE_A_RETURN_CALLBACK_SECRET` optional dedicated secret (falls back to `KUBER_ALPHA_SERVICE_SECRET`); public config exposes only booleans (`hasReturnCallbackSecret`); all flags remain OFF by default.
- `.env.example` adds `ROUTE_A_RETURN_CALLBACK_SECRET=""`.

### 1.5 Migration
- Migration `20270104000000_route_a_return_flow` applied additively to local dev DB; validated from zero on scratch DB (all **25 migrations** applied, scratch dropped); Prisma client regenerated; API restarted. No destructive changes.

---

## 2. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| New tests `route-a-return-flow.spec.ts` | **11 passed**: contract all 10 event types + invalid schema/type/sequence/time/owner/numeric/position; callback flag-off refusal; missing headers/wrong service id/bad signature/tampered body/malformed signature/expired timestamp; dedicated callback secret + nonce replay; SIGNAL_ACCEPTED apply + sanitized payload (secret-free) + outbox feedback + duplicate eventId dedupe; STALE out-of-order + GAP; unknown signal + mismatched external/owner DEAD_LETTER; ORDER_ACKNOWLEDGED/ORDER_FILLED/POSITION read-only feedback + SIGNAL_REJECTED outbox rejection; invalid JSON/contract/header mismatch; list/get/reconciliation disabled + enabled dispatch call |
| Existing Route A suites | Sprint 1 **19/19** (config test updated for all implemented flags + reconciliation requires signal feed), Sprint 2 **18/18**, Sprint 3 **14/14**, Sprint 4 **14/14** still pass |
| Full backend unit suite | **67 files passed / 11 skipped; 763 passed / 63 skipped** (exit 0; +11 new tests vs Sprint 4 752) |
| Migration | Local dev `kuber_alpha`: `20270104000000_route_a_return_flow` applied; scratch DB from zero all 25 migrations applied; Prisma client generated |
| Live API checks | API restarted, health/ready 200; authenticated `GET /api/route-a/return-events` 200 empty; public callback / `POST /route-a/returns/reconcile` with flags OFF → 503 `ROUTE_A_RETURN_CALLBACK_DISABLED` / `ROUTE_A_RECONCILIATION_DISABLED`; unauth read/reconcile 401; `/api/route-a/status` flags all false, `hasReturnCallbackSecret:false` |
| Governance/readiness unchanged | `npm run verify:readiness` **14/14 passed** (exit 0); 27 strategies/approvals unchanged; no activation/orders; Gate 4 NOT SIGNED |

---

## 3. Pending / not in Sprint 5 (as planned)

- Sprint 6: security/ops hardening, architecture guard no-execution test, read-only UI/help/docs for Route A mapping/signal/return feedback, rollback/runbook; Sprint 7 internal evidence; Sprint 8 external-gated PAPER E2E.
- External blockers unchanged: Main Kuber Alpha Route A RC1 endpoints/callback delivery in PAPER, PAPER S6 PushEnabled/PO-9, real source credentials/contracts (Aalap/Stock Options/Spread Watch/Delta Screener), owner/source mapping confirmation, formal RC1 sign-off. Flags remain OFF.
- SF-01 open; SF-02/SF-03/RET-02 closure still requires PAPER E2E evidence (return callback coded/tested locally is partial only).
- No frontend UI/help changes in Sprint 5; no finding closure claimed.
