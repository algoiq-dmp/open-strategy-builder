# Route A Alignment - Sprint 3 Implementation Report (WP2b Signal Client, Outbox Worker & Status Reconciliation)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 3 / WP2b - signed Main Kuber Alpha Route A signal client, outbox dispatch worker, unknown-outcome status resolution, manual retry/reconcile operations, contract tests against a local mock Main Route A API. No frontend/help changes (Sprint 6); no return-flow callback (Sprint 5).
**Boundaries:** PAPER-only, all Route A flags default OFF; no activation; no orders; only Main Kuber Alpha signal/status paths are called (no Middleware/Vega/broker endpoints); no Kuber Alpha/Vega source/config/DB changes; Gate 4 remains NOT SIGNED.

---

## 1. Delivered

### 1.1 Signed Route A signal client
`backend/src/modules/route-a/route-a-signal.client.ts`:
- `RouteASignalClient.submitSignal(outbox, config)`:
  - POST `${KUBER_ALPHA_BASE_URL}${ROUTE_A_SIGNAL_PATH}` (default `/api/v2/route-a/signals`).
  - Shared service HMAC headers (`X-Service-Id: strategy-factory`, `X-Service-Timestamp/Nonce/Signature`) over `POST\nPATH\nsha256(rawBody)\ntimestamp\nnonce`; no JWT fallback.
  - Stable `Idempotency-Key = outbox.idempotencyKey` and `X-Correlation-Id = outbox.correlationId`; body = persisted `requestPayload` JSON (never regenerated).
  - Timeout `ROUTE_A_TIMEOUT_MS` (default 10 s); returns `{httpStatus, body, text, timedOut, networkError}` without throwing on HTTP/network errors.
- `RouteASignalClient.getSignalStatus(signalId, config)`:
  - Signed GET on `ROUTE_A_STATUS_PATH` with `{signalId}` substituted (URL-encoded); signature canonical path is the resolved path without query; no Idempotency-Key.
- No Middleware/Vega/broker URL or order/Vega write path exists in the client.

### 1.2 Outbox dispatch worker + outcome handling
`backend/src/modules/route-a/route-a-signal-dispatch.service.ts`:
- Worker lifecycle: starts on module init only when `ROUTE_A_SIGNAL_FEED_ENABLED=true`, non-test, `ROUTE_A_WORKER_DISABLED !== 'true'`; interval `ROUTE_A_SIGNAL_INTERVAL_MS` (default 10 s); single-flight tick; flag OFF → no outbound activity.
- `processPending(limit)`:
  - Claims `PENDING`/`FAILED` due rows to `PROCESSING` with optimistic `updateMany` (stale `PROCESSING` lease recovery), same pattern as legacy sync.
  - Sends each claimed row via `RouteASignalClient`; **never creates a new `signalId`/`idempotencyKey` or new outbox row**.
  - **202/200 success envelopes** (`data.status` or top-level `status`):
    - `ACCEPTED` → outbox `ACCEPTED`; `acceptedAt`, `routeARequestId` (prefers `data.routeARequestId`, fallback `requestId`), `mainStatus`, `idempotentReplay`, `sentAt`, clears errors.
    - `PENDING`/`QUEUED` → outbox `PENDING_MAIN`; `mainStatus='PENDING'`, `routeARequestId`, no `acceptedAt`.
    - `REJECTED`/`DENIED` or HTTP 2xx `success:false` → outbox `REJECTED` with `reasonCode`/`reasonMessage` from error catalogue.
    - Missing/unknown ACK status → treated as `UNKNOWN` (`ROUTE_A_SIGNAL_ACK_INVALID`) and resolved by status query; never treated as executed/accepted.
  - **202 not treated as executed**: only intake status accepted/pending; no execution state changes.
  - **400/401/403/404/409/422 permanent 4xx** → outbox `REJECTED` with extracted error code/message (e.g., `INVALID_SIGNAL_REQUEST`, `AUTH_FAILED`, `OWNER_SUBLOGIN_NOT_ACTIVE`, `IDEMPOTENCY_CONFLICT`, `STRATEGY_INACTIVE`); no retry scheduled.
  - **408/425/429 / 5xx other than 503/504** → retryable `FAILED` with backoff (`2^attempts`, max 300 s); after `ROUTE_A_SIGNAL_MAX_ATTEMPTS` (default 5) → `DEAD_LETTER`.
  - **503/504/timeout** → outbox `UNKNOWN` (dead-letter if attempts reach max) with backoff; next worker pass **queries status first**, never immediately resends.
  - **Non-timeout network error** → retryable `FAILED` (`ROUTE_A_TRANSPORT_ERROR`) with backoff/dead-letter.
- Unknown/status resolution:
  - Worker processing `UNKNOWN` or stale `PROCESSING` rows calls `GET /api/v2/route-a/signals/{signalId}/status` signed.
  - If status found (`ACCEPTED` → `ACCEPTED`, `PENDING`/`QUEUED` → `PENDING_MAIN`, `REJECTED`/`DENIED`/`FAILED` → `REJECTED`) → update row, clear errors, set latest status; **no second POST**.
  - If 404 / `SIGNAL_NOT_FOUND` / `found:false` → safe requeue `FAILED` with backoff; a later retry sends the **same outbox row/signalId/payload/idempotencyKey**.
  - If status query errors/timeout → keep `UNKNOWN` with backoff (dead-letter at max attempts); never blind resend.
- `retrySignal(idOrSignalId)` (manual): resets to `PENDING`, attempts 0, clears main response/error fields; keeps `signalId`/`idempotencyKey`/payload intact.
- `reconcileSignal(idOrSignalId)`:
  - signed status GET; found → applies status/reason/routeARequestId; not found → returns `remoteFound:false`; flags mismatch if local status was `ACCEPTED`/`PENDING_MAIN`; does **not** change local status or resend; returns `{outboxId, signalId, ok, remoteFound, remoteStatus, mappedStatus, mismatch, outbox}` (error object on query failure).
- `reconcileSignals(limit)`:
  - checks recent non-`PENDING` rows (`ACCEPTED/PENDING_MAIN/UNKNOWN/PROCESSING/FAILED/DEAD_LETTER/REJECTED`), returns `{checked, ok, found, notFound, mismatches, errors, results}`; no duplicate signal/order creation, no direct fallback.
- Summary shape: `{processed, sent, accepted, pendingMain, rejected, failed, deadLetter, unknown, reconciled, notFound, skipped}`.

### 1.3 Endpoints (added to Route A signal controller)
All JWT-guarded, admin/trader with audit:
- `POST /api/route-a/signals/process?limit=` - run one dispatch/status-query pass now.
- `POST /api/route-a/signals/:id/retry` - manual retry reset (same signalId/idempotencyKey).
- `POST /api/route-a/signals/:id/reconcile` - signed status query for one signal.
- `POST /api/route-a/signals/reconcile?limit=` - bulk status reconciliation.
Existing read endpoints remain: `GET /api/route-a/signals`, `GET /api/route-a/signals/:id`, `POST /api/route-a/signals/enqueue`, `POST /api/route-a/test-source/events`.
- `RouteAModule` registers/provides/exports `RouteASignalClient` + `RouteASignalDispatchService`.
- No schema change/migration required in Sprint 3 (uses `RouteASignalOutbox` from Sprint 2).

---

## 2. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| New tests `route-a-signal-dispatch.spec.ts` | **14 passed**: HTTP classification/backoff, ACK/status parsers, flag-off refusal, signed POST headers/Idempotency-Key/body + 202 ACCEPTED mapping, 202 PENDING, 200 idempotent replay, permanent 400/401/403/409/422→REJECTED reason catalogue, 429/500 retryable + max-attempt DEAD_LETTER, 503 UNKNOWN→status query→ACCEPTED with no second POST, 503 UNKNOWN→status 404→FAILED→retry same idempotencyKey/body/signalId, manual retry reset, client timeout, single reconcile update/mismatch, bulk reconcile summary |
| Existing Route A tests | Sprint 1 **19/19**, Sprint 2 **18/18** still pass |
| Full backend unit suite | **65 files passed / 11 skipped; 738 passed / 63 skipped** (exit 0; +14 new tests vs Sprint 2 724) |
| API restart/live checks | API restarted (PM2 pid 45712), health/ready 200; authenticated `POST /api/route-a/signals/process` and `/signals/reconcile` with flag OFF → **503 `ROUTE_A_SIGNAL_FEED_DISABLED`**; `GET /api/route-a/signals` 200 count 0; `GET /api/route-a/status` flags all false; unauth `/signals/process` + `/signals/reconcile` → 401 |
| Migration status | 23 migrations up to date (no new migration in Sprint 3) |
| Governance/readiness unchanged | `npm run verify:readiness` **14/14 passed** (exit 0); 27 strategies/approvals/sync unchanged; no activation/orders; Gate 4 NOT SIGNED |

---

## 3. Pending / not in Sprint 3 (as planned)

- Sprint 4: semantic source intake (signed webhook/API/poller), provider adapter integration (Aalap/HTTP), source binding/config, `SOURCE_CONNECTOR_MATRIX.md`, labelled PAPER test source already available.
- Sprint 5: signed return-event callback consumer + reconciliation/feedback; Sprint 6: security/ops/UI/help + architecture guard; Sprint 7: internal evidence; Sprint 8: external-gated PAPER E2E.
- External blockers unchanged: Main Kuber Alpha `POST /api/v2/route-a/signals` + `GET .../status` (RC1) not yet implemented in Kuber; PAPER S6 push/PO-9 service principal, owner/source mapping confirmation, formal RC1 sign-off; flags remain OFF.
- No frontend UI/help changes in Sprint 3; no finding closure claimed.
