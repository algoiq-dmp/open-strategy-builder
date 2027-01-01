# Route A Alignment - Sprint 2 Implementation Report (WP2a Route A Signal Contract, Eligibility & Producer)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 2 / WP2a - strict Route A signal request contract, fail-closed eligibility gate, producer from normalized source input / observe-only evaluation, PAPER-labelled test source, `RouteASignalOutbox` persistence and ops read/enqueue endpoints. **No outbound Main Kuber Alpha send** (Sprint 3), no frontend/help changes (Sprint 6).
**Boundaries:** PAPER-only, all Route A flags default OFF; no activation/deactivation; no orders; no Vega/Middleware/broker network calls; no Kuber Alpha/Vega changes; Gate 4 remains NOT SIGNED.

---

## 1. Delivered

### 1.1 Strict Route A signal contract v1.0-RC1
`backend/src/modules/route-a/route-a-signal.contract.ts`:
- `validateRouteASignalRequest(input)` strict validation + normalisation returning `{ ok, value, bytes }` or `{ ok:false, code, errors }`.
- Root keys exactly: `schemaVersion`, `signalId`, `idempotencyKey`, `correlationId`, `externalStrategyId`, `canonicalStrategyId`, `externalStrategyVersion`, `configVersion`, `ownerSubLogin`, `sourceId`, `sourceType`, `generatedAtUtc`, `signal`, `strategyContext`.
- `signal` allowed keys exactly: `signalType`, `side`, `exchange`, `segment`, `symbol`, `token`, `quantity`, `orderType`, `product`, `validity`, `price?`, `triggerPrice?`, `legId?`.
- `strategyContext` allowed keys exactly: `strategyName`, `signalReason`, `ruleReference?`.
- Rejects unknown root/nested fields, secret/credential/Vega/broker fields (`password`, `secret`, `apiKey`, `api_key`, `accessToken`, `refreshToken`, `credential(s)`, `brokerAccount`, `vegaStrategySetId`, `vegaOrderId`, `authorization`, `cookie`, etc.), payloads > **64 KB** (`ROUTE_A_SIGNAL_TOO_LARGE`), wrong schema version, bad `SF-SIG-...` signalId, bad UUID correlationId, bad canonical `STR-...` id, bad ownerSubLogin `^K[0-9]{2}-[0-9]{2}$`, configVersion < 1, bad ISO timestamp, sourceType not in `AALAP_CALL|STOCK_OPTIONS|SPREAD_WATCH|DELTA_SCREENER|SCREENER|MANUAL|OTHER`, bad signal enums (`signalType`, side, exchange NSE/BSE, segment FO/CM/CD/MCX, orderType LIMIT/MARKET/SL/SL-M, product NRML/MIS/CNC, validity DAY/IOC), invalid symbol/token/quantity/price/triggerPrice, empty strategy context fields.
- Optional `price`, `triggerPrice`, `legId`, `ruleReference` are omitted when absent; number token normalised to string; ownerSubLogin uppercase.

### 1.2 Fail-closed eligibility gate
`backend/src/modules/route-a/route-a-signal-eligibility.service.ts`:
- Reuses `resolveRouteAApprovalContext` (current-hash `StrategyReleaseApproval`; only `APPROVED` passes).
- Requires explicit `RouteAStrategyMapping` with `ownerSubLogin`, `canonicalStrategyId`, positive `configVersion`, mapped `sourceId`; checks optional input fields match mapping (`externalStrategyId`, `canonicalStrategyId`, `ownerSubLogin`, `externalStrategyVersion`, `configVersion`) and returns explicit reason codes:
  `ROUTE_A_STRATEGY_REQUIRED`, `ROUTE_A_STRATEGY_NOT_FOUND`, `ROUTE_A_APPROVAL_REQUIRED`, `ROUTE_A_MAPPING_REQUIRED`, `ROUTE_A_OWNER_MAPPING_REQUIRED`, `ROUTE_A_OWNER_INVALID`, `ROUTE_A_OWNER_MISMATCH`, `ROUTE_A_CANONICAL_MAPPING_REQUIRED`, `ROUTE_A_EXTERNAL_STRATEGY_MISMATCH`, `ROUTE_A_CANONICAL_STRATEGY_MISMATCH`, `ROUTE_A_CONFIG_VERSION_REQUIRED`, `ROUTE_A_CONFIG_VERSION_MISMATCH`, `ROUTE_A_VERSION_MISMATCH`, `ROUTE_A_SOURCE_REQUIRED`, `ROUTE_A_SOURCE_MAPPING_REQUIRED`, `ROUTE_A_SOURCE_MISMATCH`, `ROUTE_A_SOURCE_NOT_ACTIVE`, `ROUTE_A_STRATEGY_NOT_ALLOWLISTED`.
- Source active = configured PAPER source in `ROUTE_A_SOURCE_IDS` OR existing `ExternalSourceConnection` with `isEnabled=true` and `status=CONNECTED`; otherwise blocked.
- PAPER strategy allowlist (`ROUTE_A_PAPER_STRATEGY_ALLOWLIST`) enforced when non-empty, matching strategyId / externalStrategyId / canonicalStrategyId.
- Never calls Kuber Alpha/network; never executes.

### 1.3 Route A signal producer + PAPER test source
`backend/src/modules/route-a/route-a-signal-producer.service.ts`:
- `enqueueFromSource(input)`:
  - requires `ROUTE_A_SIGNAL_FEED_ENABLED=true` and valid Route A config (`assertRouteAConfigOrThrow`); otherwise `503 ROUTE_A_SIGNAL_FEED_DISABLED`;
  - resolves idempotency key (supplied → sourceEventId-derived `route-a:<sourceId>:<eventId>` → signalId); if existing outbox with same `idempotencyKey` returns existing for same strategy or `409 ROUTE_A_IDEMPOTENCY_CONFLICT` for another strategy;
  - runs eligibility gate; ineligible returns `409` with exact reason code and creates no outbox row;
  - requires `strategyContext.signalReason`; builds request using eligibility mapping values (canonical/external IDs, version, configVersion, owner, source), validates strict contract, computes canonical `requestHash` (SHA-256 canonical JSON) and byte size, persists `RouteASignalOutbox` row with `status: PENDING` **before any send**;
  - no network I/O at all; no calls to fetch/HTTP in this service.
- `enqueueFromEvaluation(input)`:
  - derives signalType from observe-only `EvaluationResult`: `ENTRY` when verdict ENTRY + `entryMatched===true`; `EXIT` when `stopTriggered`/`exitTriggered`/verdict EXIT; otherwise `409 ROUTE_A_NO_SIGNAL_VERDICT` (HOLD/INSUFFICIENT_DATA/DISABLED create no signal);
  - requires caller-supplied execution fields (`side/exchange/segment/symbol/token/quantity/orderType/product/validity/price?/triggerPrice?/legId?`) — never invents instrument/price/token; sets `strategyContext.signalReason` from supplied or evaluation summary and `ruleReference` from supplied or `rule-evaluator:<VERDICT>:<evaluationId|unsaved>`.
- `enqueueTestSource(input)`:
  - PAPER test-source path requiring non-empty `ROUTE_A_PAPER_STRATEGY_ALLOWLIST` containing the strategy/external/canonical id (`ROUTE_A_TEST_SOURCE_ALLOWLIST_REQUIRED` / `ROUTE_A_STRATEGY_NOT_ALLOWLISTED`);
  - defaults sourceId `PAPER_TEST_SOURCE`, sourceType `MANUAL`; labels `ruleReference=PAPER_TEST_SOURCE` and prefixes signal reason as PAPER TEST SOURCE; returns `{ testOnly:true, disclaimer, outbox }`; not counted as a real source connector.
- `listSignals(limit, {status?, strategyId?})` returns rows + status counts; `getSignal(idOrSignalId)` returns one row or 404.

### 1.4 Prisma migration / model
- Migration: `backend/prisma/migrations/20270102000000_route_a_signal_outbox/migration.sql` (additive).
- New model `RouteASignalOutbox`:
  - unique `signalId`, unique `idempotencyKey`, `correlationId`, `strategyId`, external/canonical strategy IDs, externalStrategyVersion, configVersion, ownerSubLogin, sourceId/sourceType, signalType, `requestPayload` JSON, `requestHash`, `payloadBytes`, status `PENDING` default, `routeARequestId?`, `mainStatus?`, `reasonCode?`, `reasonMessage?`, `attempts`, `nextAttemptAt`, `lastError?`, `sentAt?`, `acceptedAt?`, latest status/time/filled/average fields for later phases, timestamps; indexes on strategy/createdAt, status/nextAttemptAt, sourceId, createdAt; FK cascade to Strategy.
- `Strategy` relation `routeASignalOutbox RouteASignalOutbox[]`.
- `prisma validate` pass; migration applied to local dev DB (`kuber_alpha`) and verified from zero on a scratch DB (all 23 migrations); Prisma client regenerated; scratch DB dropped. Production untouched.

### 1.5 Config and endpoints
- `route-a.config.ts`: `ROUTE_A_SIGNAL_FEED_ENABLED` now accepted as implemented; other later-sprint flags remain fail-closed `ROUTE_A_FLAG_NOT_IMPLEMENTED`. All flags default OFF and still require PAPER/non-production/URL/secret/service id.
- `backend/src/modules/route-a/route-a-signal.controller.ts` (registered in `RouteAModule`, JWT-guarded):
  - `GET /api/route-a/signals?limit=&status=&strategyId=` (admin/trader/analyst)
  - `GET /api/route-a/signals/:id` (by outbox id or signalId; admin/trader/analyst)
  - `POST /api/route-a/signals/enqueue` (admin/trader + audit; strict contract validation; no send)
  - `POST /api/route-a/test-source/events` (admin/trader + audit; PAPER-only labelled test source)
- RouteAModule exports `RouteASignalEligibilityService` and `RouteASignalProducerService` for Sprint 4 source intake reuse.

---

## 2. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| New tests `route-a-signal-producer.spec.ts` | **18 passed**: contract valid/normalisation, unknown/secret/vega/broker rejection, invalid enums/ids/counts, >64 KB rejection, optional omission, eligibility success + all blockers (approval, mapping, canonical, source mapping, owner/external/canonical/version/configVersion/source mismatches, inactive sources, external CONNECTED source, allowlist), producer flag/eligibility/validation/idempotency/collision/no network, evaluation ENTRY/EXIT + HOLD/INSUFFICIENT_DATA block, PAPER test source allowlist/label, list/get/counts |
| Existing Sprint 1 tests `route-a-canonical-push.spec.ts` | 19 passed (config test updated to reflect signal flag implemented; later flags fail closed) |
| Full backend unit suite | **64 files passed / 11 skipped; 724 passed / 63 skipped** (exit 0; +18 new tests vs Sprint 1 706) |
| Migration | Local dev DB `20270102000000_route_a_signal_outbox` applied; scratch DB from zero all 23 migrations applied; Prisma client generated; `prisma migrate status` up to date |
| Live API checks | API restarted (PM2 pid 57540); `/api/health`, `/api/health/ready` 200; authenticated `GET /api/route-a/signals` 200 `{count:0,counts.pending:0,...}`; `GET /api/route-a/status` 200 flags all false/errors []; `POST /api/route-a/test-source/events` with flag OFF → 503 `ROUTE_A_SIGNAL_FEED_DISABLED`; unauth `/route-a/signals` + `/route-a/status` 401 |
| Governance/readiness unchanged | `npm run verify:readiness` **14/14 passed** (exit 0); 27 strategies/approvals/sync unchanged; no activation/orders; Gate 4 NOT SIGNED |

---

## 3. Pending / not in Sprint 2 (as planned)

- Sprint 3 (WP2b): Main Kuber Alpha signal client `POST /api/v2/route-a/signals` + status GET, outbox worker/retry/backoff/dead-letter/unknown reconciliation, manual process/retry/reconcile endpoints, contract tests vs local mock Main API.
- Sprint 4: real normalized source intake/webhook/poller + adapters + connector matrix (PAPER test source implemented here is test-only).
- Sprint 5: signed return callback + reconciliation; Sprint 6: security/ops/UI/help; Sprint 7: internal evidence; Sprint 8 PAPER E2E (external-gated).
- External blockers unchanged: PAPER S6 `PushEnabled`/PO-9, Main Route A RC1 endpoints/PAPER URL, owner/source mapping confirmation, formal RC1 sign-off. No finding closure claimed.
- No frontend UI/help changes in Sprint 2; flags stay OFF by default.
