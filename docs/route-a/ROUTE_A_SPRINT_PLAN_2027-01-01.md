# Strategy Factory Route A Alignment - Sprint Plan

**Date:** 01 Jan 2027
**Status:** PLANNING ONLY - awaiting approval to start Sprint 0
**Source prompt:** `STRATEGY_FACTORY_AI_DEVELOPER_IMPLEMENTATION_PROMPT_ROUTE_A_MIDDLEWARE.md` (v1.0)
**Audit input:** `docs/route-a/ROUTE_A_CODE_AUDIT_2027-01-01.md`
**Programme docs:** `PLATFORM_ALIGNMENT_MASTER_PLAN.md`, `PLATFORM_ALIGNMENT_NOTICE.md`

**Target chain:** Input Sources → **Strategy Factory** → Main Kuber Alpha → common Kuber Alpha Middleware (Rulebook + Risk/RMS) → Vega → return flow to Main Kuber Alpha/Strategy Factory.
**Boundary:** Strategy Factory owns strategy design/definitions, input-source configuration/ingestion, strategy evaluation, canonical strategy publication (S6), Route A signal/request publication **to Main Kuber Alpha only**, and **read-only** return-status consumption. No direct Vega/broker/order path; no execution/trading UI; PAPER-only; flags OFF by default; no production deploy; Gate 4 remains NOT SIGNED.

---

## 1. Locked decisions translated for Strategy Factory

| Decision | SF implementation rule |
|---|---|
| D-01 Route A chain | SF implements only its segment: source intake/evaluation → canonical push/signal to Main Kuber Alpha → return consumer |
| D-02 Send only to Main Kuber Alpha | No calls to Middleware, Rulebook, Risk/RMS, Vega or broker from SF; endpoint paths frozen to Main Kuber Alpha RC1/S6 |
| D-03 one common Middleware | SF does not duplicate Rulebook/Risk; it consumes outcomes from return events/status |
| D-04..D-05 identity owned by Kuber | SF supplies stable external strategy IDs/versions and reconciles to `STR-...` returned by S6; SF never asserts another customer's Sub Login/Customer ID; explicit owner/source mapping only |
| D-06 no direct execution | Architecture guard forbids order/Vega/broker/execution transports in `route-a` and any new code |
| D-07 normalized return flow | SF consumes signed return events from Kuber/Main Kuber Alpha; read-only feedback state |
| D-08 PAPER only / fail closed | All Route A flags default OFF; startup validation; enabled config requires PAPER/allowlist/non-production; no fallback if Main Kuber Alpha unavailable |
| D-09 contract-first | S6 frozen; RC1 draft frozen in code with schema version `1.0`; changes require sign-off/change record |
| D-10 evidence-based closure | No finding closed on docs/unit tests alone; PAPER E2E evidence required where specified |

---

## 2. Baseline and proposed schedule

### 2.1 Baseline to freeze in Sprint 0
- Current branch/HEAD: `master` / `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c`; working tree dirty (~365 paths, uncommitted). **Do not reset.** Create a safe baseline checkpoint (owner-approved commit or backup snapshot + new branch `feature/route-a-alignment`).
- Re-run and record actual baseline on the frozen branch:
  - `frontend/`: `npx tsc --noEmit`; `npx vitest run --maxWorkers=2 --testTimeout=120000`
  - `backend/`: `npx tsc --noEmit`; `npx vitest run --maxWorkers=2`
  - optional scratch PostgreSQL integration suites when `TEST_DATABASE_URL` is available; `npm run verify:readiness` (read-only)
- Prior recorded baseline (reference only, 01 Jan 2027): backend **685 passed / 63 skipped**, frontend **52 files / 476 passed**, both `tsc` clean, scratch integration **11 suites / 63 tests**, help coverage **16/16**, ops config **8/8**, live readiness **14/14**.

### 2.2 Proposed sprint calendar (indicative working dates - confirm with programme owner)
| Sprint | WP mapping | Proposed dates | Theme | Exit gate |
|---|---|---|---|---|
| **Sprint 0** | WP0 | Mon 04 Jan - Fri 08 Jan 2027 | Baseline, branch, discovery, flags/config skeleton, docs & external requests | Baseline recorded; flags OFF; WP0 docs; external requests sent |
| **Sprint 1** | WP1 | Mon 11 Jan - Fri 16 Jan 2027 | Canonical Strategy Push (S6) + shared service auth | S6 push contract tests vs mock; legacy sync preserved; mapping persisted |
| **Sprint 2** | WP2a | Mon 18 Jan - Fri 23 Jan 2027 | Route A signal contract, eligibility & producer + signal outbox schema | DTO/eligibility/producer tests; no emission without approval+mapping |
| **Sprint 3** | WP2b | Mon 25 Jan - Fri 30 Jan 2027 | Route A signal client/outbox worker + contract tests vs mock Main API | All RC1 HTTP outcomes handled; fail-closed; no direct fallback |
| **Sprint 4** | WP3 | Mon 01 Feb - Fri 12 Feb 2027 | Input-source ingestion/adapters + PAPER test source + connector matrix | Labelled test source path; per-source evidence/blockers |
| **Sprint 5** | WP4 | Mon 15 Feb - Fri 20 Feb 2027 | Return-flow signed consumer + reconciliation | Signature/replay/dedupe/sequence/gap tests; reconciliation job |
| **Sprint 6** | WP5 + UI | Mon 22 Feb - Fri 27 Feb 2027 | Security/ops hardening, read-only UI/help/docs, rollback | Full config/security/architecture guard; UI + help/PDF updated |
| **Sprint 7** | WP6 (internal) | Mon 01 Mar - Fri 05 Mar 2027 | Full regression, contract/security evidence pack, completion report draft | All internal tests green; evidence pack; external blockers listed |
| **Sprint 8** | WP6 (PAPER, external-gated) | Starts only after PAPER inputs/sign-off (aligned with programme Phase 2 Sprint 4 / Phase 4 Sprint 6) | PAPER E2E through Main Kuber Alpha → Middleware → Rulebook/Risk → Vega PAPER → return flow | PAPER evidence; justified finding status updates; final report |

Dates are indicative and do not commit the programme; external-gated Sprint 8 cannot start until section 8 inputs arrive. Coding Sprints 0-7 use local mocks and flags OFF.

---

## 3. Target Strategy Factory architecture

### 3.1 New backend module
Create `backend/src/modules/route-a/` (NestJS module, imported by `AppModule`) with clear sub-components:

| Component | Responsibility | Reuses |
|---|---|---|
| `route-a.config.ts` | Flag/config parsing, validation, production refusal, PAPER allowlist, status without secrets | `load-env`, `integration-settings` |
| `service-auth/` (shared, `backend/src/common/service-auth/`) | Outbound `X-Service-*` signer + inbound verifier (`METHOD\nPATH\nsha256(rawBody)\ntimestamp\nnonce`, nonce replay, service id allowlist) | Existing `buildKuberAlphaServiceHeaders`, `ExecutionServiceAuthService`, `buildServiceSignature` |
| `route-a-canonical-push.service.ts` + client | Build S6 payload, persist outbox, POST/PUT, status refresh, health, ack/conflict/replay handling | `buildCanonicalEnvelope`, `CanonicalStrategyExporter`, `StrategyReleaseApproval`, `RiskGovernance` |
| `route-a-identity.service.ts` | Strategy ↔ Route A mapping (`externalStrategyId`, ownerSubLogin, sourceId, canonicalStrategyId, configVersion, Kuber status), reconciliation | Prisma new mapping table |
| `route-a-signal-eligibility.service.ts` | Approved + mapped + allowlisted + active source gate; approval evidence ref | `StrategyReleaseApproval`, `StrategyRiskGovernanceService`, mapping |
| `route-a-signal-producer.service.ts` | Normalized source event / evaluation result → strict `RouteASignalRequest`, persist signal outbox before send | `rule-evaluator`, provider adapters, source intake |
| `route-a-signal.client.ts` + worker | POST signal, GET status, error catalogue/timeout/unknown reconciliation; retry/backoff/dead-letter | Outbox claim pattern from `strategy-sync` |
| `route-a-source-intake.service.ts` (+ controller) | Signed webhook/API/manual PAPER test source intake; provider poller; vault/SSRF; normalise source event; dedupe | `external-source` module, `CredentialVaultService`, `ProviderAdapterRouter`, `AalapProviderAdapter`, `HttpProviderAdapter` |
| `route-a-return.service.ts` (+ public callback controller) | Verify signed callback, persist sanitized event, dedupe eventId, sequence/stale/gap/mismatch handling, update read-only feedback | `ExecutionServiceAuthService` pattern, `IdempotencyRecord` |
| `route-a-reconciliation.service.ts` | Compare SF outbox/signals vs Kuber status; flag mismatches; optional background worker | Outbox tables, status client |
| `route-a.controller.ts` | Ops/status/read endpoints + manual worker/reconcile/retry endpoints (role-gated, audited) | `Roles`, `AuditLog`, `CurrentUser` |
| `route-a.module.ts` | Wiring | PrismaModule, optional modules |

### 3.2 Data flow (SF-side)
1. **Input source event** arrives via signed provider webhook/API/manual/test source/poller; stored/deduped (test source explicitly labelled).
2. **Mapping/evaluation**: resolve source → external strategy / base strategy → Route A mapping; evaluate rule/eligibility (observe-only); only approved+mapped+allowlisted strategies are eligible.
3. **Signal outbox** row persisted (stable `signalId`/`idempotencyKey`) before any HTTP.
4. **Route A worker** sends `POST /api/v2/route-a/signals` to Main Kuber Alpha with service HMAC + `Idempotency-Key`; handles 202/200/4xx/429/5xx/timeout; unknown → status query/reconcile, never new signal/key.
5. **Return callback** `POST /api/integration/kuber-alpha/route-a/return-events` verified, stored, applied read-only; status/reconciliation fills gaps.
6. **Canonical push worker** (S6) sends approved strategy definition to `POST/PUT /api/v2/strategy-factory/strategies`, maps `STR-...`, refreshes `GET .../status`; legacy `/api/v1/strategy-imports` outbox remains working.

### 3.3 Feature flags & configuration plan (all default OFF)
| Variable | Default | Purpose / gate |
|---|---|---|
| `ROUTE_A_ENV` | `DISABLED` | `DISABLED | PAPER`; `PAPER` required to enable any Route A flag |
| `ROUTE_A_CANONICAL_PUSH_ENABLED` | `false` | S6 push worker/client |
| `ROUTE_A_SIGNAL_FEED_ENABLED` | `false` | Route A signal producer/outbox/client |
| `ROUTE_A_SOURCE_INTAKE_ENABLED` | `false` | External source intake/test source |
| `ROUTE_A_RETURN_CALLBACK_ENABLED` | `false` | Public return-event callback |
| `ROUTE_A_RECONCILIATION_ENABLED` | `false` | Periodic status reconciliation |
| `ROUTE_A_CONTRACT_STATUS` | `TBD` | Informational config gate; code never auto-sets `SIGNED`/`PAPER_APPROVED` |
| `ROUTE_A_PAPER_ONLY` | `true` | Must stay true in this delivery; production refusal if any flag enabled with `NODE_ENV=production` or `ROUTE_A_PAPER_ONLY=false` |
| `ROUTE_A_PAPER_STRATEGY_ALLOWLIST` | empty | Comma-separated strategy UUIDs / externalStrategyIds allowed for Route A signals in PAPER |
| `ROUTE_A_SOURCE_IDS` | empty | Comma-separated configured source IDs allowed for Route A intake |
| `ROUTE_A_DEFAULT_OWNER_SUB_LOGIN` | empty | Optional PAPER test default (must match `^K[0-9]{2}-[0-9]{2}$`); explicit mapping table overrides; never guesses |
| `KUBER_ALPHA_BASE_URL` | existing | Main Kuber Alpha base URL (must be `https://` unless loopback dev) |
| `KUBER_ALPHA_SERVICE_ID` | existing / `strategy-factory` | Service id for outbound HMAC |
| `KUBER_ALPHA_SERVICE_SECRET` | existing env/vault | Outbound signing secret; never logged/returned; required when any flag enabled |
| `ROUTE_A_SIGNAL_PATH` | `/api/v2/route-a/signals` | Frozen RC1 path |
| `ROUTE_A_STATUS_PATH` | `/api/v2/route-a/signals/{signalId}/status` | Frozen RC1 path |
| `ROUTE_A_CALLBACK_PATH` | `/api/integration/kuber-alpha/route-a/return-events` | Frozen callback path |
| `ROUTE_A_TIMEOUT_MS` | `10000` | HTTP timeout (10 s) |
| `ROUTE_A_CALLBACK_TOLERANCE_SECONDS` | `300` | Replay window for callback timestamp |
| `ROUTE_A_RETURN_CALLBACK_SECRET` | empty (fallback to configured service secret/Integration Settings only if owner confirms) | Inbound callback HMAC secret; confirm with Kuber owner |
| `ROUTE_A_PUSH_INTERVAL_MS` / `ROUTE_A_SIGNAL_INTERVAL_MS` / `ROUTE_A_RECONCILE_INTERVAL_MS` | e.g. 15000 / 10000 / 60000 | Workers; disabled in `VITEST` |

Startup validation: when any flag is true → require valid URLs, secret, non-production + PAPER env, allowlist/mapping rules; otherwise fail startup (fail closed). Status APIs expose only configured boolean/masked metadata.

---

## 4. Data model / migrations plan (additive Prisma)

All migrations additive; no destructive changes to legacy tables; test on scratch DB; production never auto-applied.

| Sprint | Model(s) (proposed) | Key fields / constraints | Purpose |
|---|---|---|---|
| 1 | `RouteAStrategyMapping` | `strategyId` unique, `externalStrategyId` unique (stable, proposed `SF-STRAT-<uuid>`), `ownerSubLogin`, `sourceId?`, `canonicalStrategyId?` unique-when-set, `configVersion?`, `kuberStrategyStatus?`, `mapStatus?`, `kuberFingerprint?`, `lastApprovalStatus?`, `approvalEvidenceRef?`, `lastPushedVersion?`, `lastPushedSnapshotHash?`, `lastStatusAt?`, timestamps | Identity/status mapping and reconciliation |
| 1 | `RouteACanonicalPushOutbox` | `strategyId`, `externalStrategyId`, `operation` POST/PUT, `version`, `definitionSha256`, `fingerprint`, `payload`, `payloadHash`, `status` PENDING/PROCESSING/SENT/ACK_REJECTED/FAILED/DEAD_LETTER, `ack?`, `reasonCode?`, `canonicalStrategyId?`, `configVersion?`, `idempotentReplay`, `attempts`, `nextAttemptAt`, `lastError/Code`, `sentAt`, timestamps; unique logical key + status index | Persist before send; retry/idempotency/audit |
| 2 | `RouteASignalOutbox` | `signalId` unique, `idempotencyKey` unique, `correlationId`, `strategyId`, `externalStrategyId`, `canonicalStrategyId`, `externalStrategyVersion`, `configVersion`, `ownerSubLogin`, `sourceId`, `sourceType`, `signalType`, `requestPayload` Json, `requestHash`, `payloadBytes`, `status` PENDING/PROCESSING/ACCEPTED/PENDING_MAIN/REJECTED/FAILED/DEAD_LETTER/UNKNOWN, `routeARequestId?`, `mainStatus?`, `reasonCode?`, `reasonMessage?`, `attempts`, `nextAttemptAt`, `lastError`, `sentAt`, `acceptedAt`, latest feedback fields, timestamps; unique idempotency + status index | Signal persistence/idempotency/status/ops |
| 2 | `RouteASourceEvent` (optional if not folded into signal) | `sourceId`, provider event/signal ids, `idempotencyKey`, `payloadHash`, raw/sanitized payload, processing status, linked `signalId?`, error; unique source+dedupe key | Source-event dedupe/audit |
| 5 | `RouteAReturnEvent` | `eventId` unique, `eventType`, `sequence`, `occurredAtUtc`, `receivedAt`, `correlationId`, `signalId`, `routeARequestId?`, `externalStrategyId?`, `canonicalStrategyId?`, `ownerSubLogin?`, `sourceId?`, `clientOrderId?`, `vegaOrderId?`, `tradeId?`, `status?`, `filledQuantity?`, `averagePrice?`, `reasonCode?`, `reasonMessage?`, `position?` Json, `sanitizedPayload` Json, `processingStatus` APPLIED/DUPLICATE/STALE/GAP/MISMATCH/DEAD_LETTER, `rejectionReason?`, timestamps; unique eventId + indexes signal/sequence/order | Return flow ledger/dedupe/reconciliation |
| 5 | `RouteAReconciliationRun` (or fields on outbox) | `startedAt`, `finishedAt`, counts, mismatches Json | Status reconciliation evidence |
| Reuse | `IdempotencyRecord` | scope `route-a-return-nonce` for callback replay; keep `execution-service-nonce` for existing handshake | Nonce replay |

Naming/paths finalised in Sprint 1/2 design review; migration names follow existing timestamp convention. Legacy `StrategySyncOutbox`/`StrategyImportLink` remain untouched; canonical push separate tables/status.

---

## 5. API / controller surface plan

| Area | Endpoint (SF) | Auth | Notes |
|---|---|---|---|
| Ops status | `GET /api/route-a/status` | JWT admin/trader/analyst | Flags, contract status, mapped count, outbox summaries, last events/errors; no secrets |
| Mappings | `GET /api/route-a/mappings`; `PUT /api/route-a/strategies/:strategyId/mapping` | read analyst+; write admin/trader + audit | Manual ownerSubLogin/sourceId/allowlist mapping; validates `Kxx-yy`; never auto-asserts customer identity |
| Canonical push ops | `GET /api/route-a/canonical-push/status`; `POST /api/route-a/canonical-push/process`; `POST .../strategies/:id/enqueue`; `POST .../:outboxId/retry`; `POST .../reconcile` | read analyst+; actions admin/trader + audit | Manual control; worker also runs when flag enabled |
| Signals read/ops | `GET /api/route-a/signals`; `GET /api/route-a/signals/:id`; `POST /api/route-a/signals/process`; `POST /api/route-a/signals/:id/retry`; `POST /api/route-a/signals/reconcile` | read analyst+; actions admin/trader + audit | No trading UI; read-only feedback |
| Test source | `POST /api/route-a/test-source/events` (PAPER-only allowlist, labelled TEST_SOURCE) | admin/trader + audit | Validates pipeline; not a real source connector and not counted for SF-01 closure |
| Source intake | Signed provider webhook/API intake per configured external source (`/api/route-a/sources/:sourceId/events` or external-source webhook route) + manual/poll worker | provider signature/vault; admin/trader manual | Reuses `external-source` vault/SSRF/adapters; only when `ROUTE_A_SOURCE_INTAKE_ENABLED` |
| Return callback | `POST /api/integration/kuber-alpha/route-a/return-events` | `@Public()` + Service HMAC (`X-Service-Id: kuber-alpha`, `X-Service-Timestamp/Nonce/Signature`), raw body | Frozen path; dedupe/sequence; 2xx ack; reject unsigned/replayed/unknown |
| Return read | `GET /api/route-a/return-events`; `GET /api/route-a/signals/:id/events` | analyst+ | Read-only feedback/ops |
| Health | `GET /api/route-a/health` | public or analyst+ (no secrets) | Config readiness/flag state only |

CSRF/guard note: public signed callback must bypass cookie-CSRF (no cookie auth) and use dedicated safe rate-limit/throttle bucket; add tests. Legacy routes remain.

---

## 6. Detailed sprint execution plan

### Sprint 0 - WP0 Baseline, discovery, safety flags, documentation
**Goal:** freeze a safe baseline and create Route A safety/config foundation without external calls.
Tasks:
1. Owner-approved baseline checkpoint of dirty tree; create branch `feature/route-a-alignment`; record HEAD/diff/snapshot location.
2. Re-run and record baseline commands/tests (section 2.1); note pre-existing failures separately.
3. Create WP0 docs under `docs/route-a/`: `BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md` (link audit), `SOURCE_CONNECTOR_MATRIX.md` (initial inventory + blockers), `CONTRACT_V1_RC1_RESPONSE.md` (assumptions/questions), `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md` (owner names pending confirmation).
4. Confirm inventory: strategy-sync, external-source adapters, rule evaluator, canonical exporter, approvals, integration settings, vault, connectivity; confirm no direct execution path.
5. Implement `route-a` module skeleton + `route-a.config.ts` flags/config validation/production refusal/PAPER guard + `GET /api/route-a/status` (read-only, no external calls) + `.env.example` placeholders (non-secret); unit tests for flags/refusal.
6. Send external input requests (section 8): PAPER S6 enablement/PO-9, Route A RC1 endpoints, owner/source mappings, source owner contracts, test strategies, formal RC1 sign-off.
**Tests:** existing suites unchanged; new config/status tests; architecture guard seed test.
**Exit:** branch/baseline recorded; flags OFF and tested; WP0 docs present; external requests logged.

### Sprint 1 - WP1 Canonical Strategy Push (S6 contract)
**Goal:** publish approved strategy definitions to Kuber Alpha via existing S6 contract with canonical mapping, without activating and without breaking legacy sync.
Tasks:
1. Extract shared service-auth signer into `backend/src/common/service-auth` (or equivalent); keep `buildKuberAlphaServiceHeaders` export as compatibility wrapper; known-vector tests; no JWT fallback in Route A push.
2. Prisma migration + models: `RouteAStrategyMapping`, `RouteACanonicalPushOutbox`; indexes/unique keys; rollback notes.
3. `RouteACanonicalPushClient`:
   - `POST /api/v2/strategy-factory/strategies` (new) and `PUT /api/v2/strategy-factory/strategies/{externalStrategyId}` (existing/version update, body ID match);
   - payload mapper from `buildCanonicalEnvelope`: `externalStrategyId`, `name`, `version`, `ownerSubLogin`, `originModule: STRATEGY_FACTORY`, optional `sourceId`, `approvalStatus`, `approvalEvidenceRef`, `canonicalDefinition`, `definitionSha256`, `effectiveFromUtc`, optional `notes`; strict root allowed fields; `definitionSha256` scope confirmed with Kuber (default canonical JSON of definition);
   - ack parsing: ACCEPTED/PENDING/REJECTED, `reasonCode`, `canonicalStrategyId`, `configVersion`, `status=REGISTERED_INACTIVE`, `idempotentReplay`, `reasons`; status refresh `GET .../status?ownerSubLogin=...`; health `GET .../health`;
   - error mapping: `STRATEGY_FACTORY_PUSH_DISABLED` 503, `AUTH_FAILED`/401/403/`STRATEGY_FACTORY_SERVICE_AUTH_REQUIRED`, `EXTERNAL_VERSION_CONFLICT`, `SOURCE_MISMATCH`, `SOURCE_NOT_FOUND/ACTIVE`, `STRATEGY_FACTORY_SCHEMA_INVALID`, 409 race; no activation/deploy.
4. Approval/eligibility mapping: local approved gate from current-hash `StrategyReleaseApproval` (`LIVE_APPROVED`, confirm `PAPER_APPROVED` mapping) + risk governance GO/approved; evidence ref from approval/report id; PENDING/REJECTED statuses acked no write; do not push unapproved as APPROVED.
5. Outbox worker (claim/backoff/dead-letter/lease), persist-before-send, same payload/idempotency on retry, manual process/retry/enqueue/status endpoints, reconciliation/status refresh and legacy compatibility (`StrategyImportLink` untouched; separate diagnostics).
6. Hooks: enqueue on strategy save/status change/approval grant (testing approval/risk governance) or periodic reconciler scanning eligible mapped strategies; idempotent by strategy/definitionSha/version.
7. Tests: unit DTO/signing exact vectors/payload mapping/ack/idempotency/conflict/replay/outbox retry/auth failure; contract tests against local mock Kuber S6 server built from actual validator/controller; compatibility test legacy sync unchanged.
**Exit:** S6 mock contract tests pass; mapping persisted; flags OFF default; no legacy regression; no activation.

### Sprint 2 - WP2a Route A signal contract, eligibility and producer
**Goal:** strict Route A signal request contract + safe eligibility + producer from normalized/evaluated source data; persist before send.
Tasks:
1. `RouteASignalRequestDto`/validator (RC1-draft): required schemaVersion `1.0`, `signalId` (`SF-SIG-...` unique), `idempotencyKey` (stable), `correlationId`, `externalStrategyId`, `canonicalStrategyId`, `externalStrategyVersion`, `configVersion`, `ownerSubLogin`, `sourceId`, `sourceType` enum (`AALAP_CALL|STOCK_OPTIONS|SPREAD_WATCH|DELTA_SCREENER|SCREENER|MANUAL|OTHER`), `generatedAtUtc`, `signal` fields (`signalType` ENTRY/EXIT/ADJUSTMENT/SQUARE_OFF; side BUY/SELL; exchange NSE/BSE; segment FO/CM/CD/MCX per RC1; symbol; token; quantity > 0; orderType LIMIT/MARKET/SL/SL-M; product NRML/MIS/CNC; validity DAY/IOC; price/trigger; optional legId), `strategyContext`; reject unknown/secret/oversized fields; max 64 KB; validate tokens/identifiers; no Vega IDs/credentials/broker accounts.
2. Signal eligibility service: requires local approval, canonical mapping with present `canonicalStrategyId`, eligible `ownerSubLogin`/source mapping, source active/enabled, strategy in PAPER allowlist when configured; block no-mapping/approval/pending/rejected with explicit reason; never emit for unmapped/unapproved; no fallback.
3. Producer integration: normalized source event / rule evaluation result (reuse `rule-evaluator` + live observation/compiled config) → signal request; `signalType`/leg fields from evaluation/source; PAPER test source path labelled test-only; service API for enqueue (no execution side effects).
4. Prisma migration: `RouteASignalOutbox` (+ optional `RouteASourceEvent`), unique `signalId`/`idempotencyKey`; persist before send; request hash/payload for replay.
5. Ops endpoints: list/get signals; enqueue/test-source endpoint flagged PAPER-only; audit; role gates.
6. Tests: strict DTO/oversize/unknown fields; eligibility blockers (unapproved/unmapped/missing source/allowlist); producer from evaluation/test source; persistence/idempotency; no emission without mapping/approval; architecture guard no order/Vega call.
**Exit:** unit/contract tests pass; signals never emitted for ineligible strategies; flags OFF.

### Sprint 3 - WP2b Route A signal client, dispatch worker and status
**Goal:** safely deliver outbox signals to Main Kuber Alpha and record outcomes with fail-closed semantics.
Tasks:
1. `RouteASignalClient`: `POST {ROUTE_A_SIGNAL_PATH}` signed service headers + `Idempotency-Key` stable, `X-Correlation-Id`, timeout 10 s, zero unsafe retries; `GET {ROUTE_A_STATUS_PATH}` signed.
2. Outcome handling per RC1: 202 accepted (store `routeARequestId`, status ACCEPTED/PENDING; not treated as executed), 200 idempotent replay, 400 invalid, 401/403 auth/ownership, 409 idempotency conflict, 422 business reject (strategy inactive/unmapped/source/owner), 429 rate limit/backoff, 503/504/timeout unknown → status query/reconcile with same idempotency key, never new signal/key, never direct fallback.
3. Worker: claim/lease/backoff/dead-letter; retry unknown by status query; update signal status/reason; manual process/retry/reconcile endpoints; ops status includes outbox counts and last errors.
4. Contract tests against local mock Main Route A server covering every status/outcome and network timeout; verify no duplicate logical signal on retries; verify no call to Middleware/Vega.
5. Docs: `CONTRACT_V1_RC1_RESPONSE.md` updated with actual request/response samples (redacted) and assumptions.
**Exit:** all RC1 HTTP/error cases tested; flags OFF; no direct fallback; status APIs no secrets.

### Sprint 4 - WP3 Input-source ingestion and adapters (SF-01 support)
**Goal:** wire SF-owned/available input sources into normalized intake/evaluation/Route A; document blockers honestly.
Tasks:
1. Source-level Route A binding config: source `sourceId`/`sourceType`/ownerSubLogin/allowlist/PAPER-test flag stored via existing `ExternalSourceConnection.settings` or additive fields/table; admin/trader edit with audit; no secrets exposed.
2. Normalized source-event intake for external-source module:
   - signed provider webhook route(s) (HMAC/SHARED_SECRET) using per-source sealed webhook secret, SSRF/URL allowlist, throttle bucket for webhook/Route A intake;
   - manual/test source event endpoint for PAPER-only labelled test source;
   - provider poller (when enabled/configured) invoking existing adapter `listSignals` (Aalap TALK-01 closed calls) and `parseSignal`/`splitWebhookPayloads`; idempotency/dedupe by provider signal id/trade reference;
   - reuse `CredentialVaultService`, `ProviderAdapterRouter`, `AalapProviderAdapter`, `HttpProviderAdapter`, `ExternalMappingService`, `RuleTemplateService`.
3. Orchestration: source event → mapping (`ExternalStrategyMapping`/rule template/base strategy) → observation/evaluation (rule-evaluator where data sufficient) → Route A signal producer (eligibility gate). Missing mapping/risk/template held with reason; no signal; no execution.
4. Aalap live/PAPER validation if credentials/contract supplied; otherwise record blocker. Stock Options/Spread Watch/Delta Screener/other screeners: inspect existing references (none found), record `BLOCKED_OWNER` with exact needed inputs; no invented endpoints/credentials. Manual input/test source labelled test-only and not counted as real connector.
5. Publish `docs/route-a/SOURCE_CONNECTOR_MATRIX.md`: per source owner, input API/webhook/feed, provider profile, ingestion path, evaluation path, evidence path, status (`CONNECTED_PAPER`/`CONFIG_ONLY`/`NOT_IMPLEMENTED`/`BLOCKED_OWNER`).
6. Tests: webhook signature/replay/dedupe; Aalap payload split/parse; manual/test source; mapping/evaluation → signal eligibility; vault/SSRF guards; poller retries; no secrets in logs.
**Exit:** LABELLED test source end-to-end to signal outbox; Aalap adapter path covered/blocked documented; connector matrix current; no fabricated connectors.

### Sprint 5 - WP4 Route A return-flow consumer and reconciliation
**Goal:** consume signed return events from Kuber/Main Kuber Alpha safely and reconcile signal status.
Tasks:
1. Prisma migration: `RouteAReturnEvent` (+ optional reconciliation run table); unique `eventId`; index signal/order/sequence.
2. Callback `POST /api/integration/kuber-alpha/route-a/return-events`:
   - `@Public()` raw-body controller; verify `X-Service-Id: kuber-alpha` + `X-Service-Timestamp/Nonce/Signature` over `POST\n/api/integration/kuber-alpha/route-a/return-events\nsha256(rawBody)\ntimestamp\nnonce` (reuse/extend shared verifier; `ROUTE_A_RETURN_CALLBACK_SECRET` or confirmed shared secret); reject missing/invalid/expired/replayed 401/403/409 (or contract-appropriate), do not apply;
   - request size/validation limits; acknowledge 2xx JSON `{accepted:true}`; sanitize payload; never log secrets; optional `X-Service-Event-Id/Type` consistency check.
3. Event processing:
   - dedupe by `eventId` (duplicate → 200 duplicate ack, no reapply);
   - monotonic `sequence` per signal/order; stale/out-of-order ignored/flagged; gap detection stores GAP and triggers status query reconcile;
   - validate event matches emitted signal/strategy/owner/source; unknown/mismatched → dead-letter/alert (no state corruption);
   - persist sanitized event; update read-only signal/strategy/source feedback status fields (accepted/rejected/order ack/partial/fill/cancel/modify/trade/position); event types `SIGNAL_ACCEPTED`, `SIGNAL_REJECTED`, `ORDER_ACKNOWLEDGED`, `ORDER_PARTIALLY_FILLED`, `ORDER_FILLED`, `ORDER_REJECTED`, `ORDER_CANCELLED`, `ORDER_MODIFIED`, `TRADE`, `POSITION`; no execution/trading actions.
4. Reconciliation job/endpoint: signed `GET status` for non-terminal/stale/unknown signals; compare with stored; flag mismatches; no duplicate signals/orders; no direct Vega fallback; status/ops visibility.
5. Read APIs for return events/feedback; role gating; audit.
6. Tests: valid/invalid signature, missing headers, timestamp expired, nonce replay, duplicate event, out-of-order/stale, sequence gap, unknown signal/owner/source mismatch, dead-letter, retry/duplicate delivery, reconciliation missing/mismatch, read-only state; raw body exactness.
**Exit:** callback + reconciliation tests pass; flags OFF; no secrets; no trading controls.

### Sprint 6 - WP5 Security/config/ops hardening + read-only UI/help/docs
**Goal:** production-grade Route A safeguards, operability and read-only visibility.
Tasks:
1. Security/config: complete `.env.example` Route A placeholders; startup validation for enabled flags/PAPER refusal/prod refusal; HTTPS required outside loopback; timeout/retries/rate limits; callback throttle bucket (+ CSRF exemption verified for signed callback); secret masking/log redaction; no secret in status/errors/evidence; test `GET /health`/status redaction.
2. Architecture guard test: scan `route-a` and related modules for forbidden order/Vega/broker/execution endpoints/transports (`/api/orders`, Vega order endpoints, broker calls, execution transport envs) — must be absent; assert only allowed endpoints Main Kuber Alpha S6 + Route A + callback. Keep legacy non-executing metadata untouched (documented).
3. Read-only UI/ops visibility:
   - Extend `/readiness` (`frontend/src/app/readiness/page.tsx` + `frontend/src/api/strategy-sync.ts` or new `api/route-a.ts` + derived helpers) with read-only Route A panel: flag/contract status, canonical mapping/status (`externalStrategyId`, `canonicalStrategyId`, `configVersion`, Kuber status), signal outbox/status counts, latest feedback/return events, reconciliation mismatches, blockers; no trade/activate/order controls; role gates (analyst read, admin/trader actions only for safe queue/retry if included).
   - Extend `/external-sources` (and `/external-sources/[id]` if needed) with per-source Route A binding/status and connector matrix label (test-only/source blockers).
   - If a dedicated `/route-a` page is preferred, add route + `PAGE_HELP_TOPICS` + `help-page-articles.ts` + `help-page-details.ts` (≥6 sections/1800 chars) + `help-coverage` update + Help PDF regeneration; otherwise extend existing topics and update help articles/details accordingly. Update `docs/route-a/` and help/data docs; regenerate `docs/Strategy-Factory-Detailed-Help-Guide-2027.pdf` and `frontend/public/help/Strategy-Factory-Detailed-Help-Guide.pdf` via `npm run build:help-pdf` if help content changes.
4. Runbook/rollback doc under `docs/route-a/` (flags OFF restores prior behaviour; additive migrations no destructive rollback; no direct fallback introduced); config matrix; ops procedures.
5. Frontend tests (components/API/roles/read-only/no trading controls), backend config/security/guard tests; `tsc` clean.
**Exit:** security/config/guard tests pass; UI read-only + help coverage pass; no secrets/evidence leaks; rollback documented.

### Sprint 7 - WP6 Internal verification, regression & completion report draft
**Goal:** code-complete internal evidence without overstating PAPER/finding closure.
Tasks:
1. Full backend + frontend suites and `tsc`; targeted new Route A suites; architecture/security/help tests; scratch PostgreSQL integration for new migrations (migrate deploy from zero/current, rollback notes).
2. Contract test suite with local mocks: S6 push matrix, Route A Main outcome matrix, signed callback/replay/dedupe/gap/reconcile matrix; source intake test-source matrix.
3. Create `docs/route-a/evidence/` evidence pack: commands, pass/fail counts, redacted request/response samples, correlation/mapping samples, migration IDs, flags OFF proof, no-live/no-production confirmation, blocker list.
4. Draft `docs/route-a/ROUTE_A_COMPLETION_REPORT.md`: findings status as **OPEN/PARTIAL with code/tests only where PAPER evidence still required**, files, migrations, tests, blockers, next steps.
5. Verify no unintended live state change (27 strategies, approvals/readiness unchanged; flags OFF; no orders/activation); `verify:readiness` unchanged.
**Exit:** all internal tests green or pre-existing failures documented; evidence pack complete; completion report draft; Sprint 8 blocked only by external inputs.

### Sprint 8 - WP6 PAPER E2E and finding closure (external-gated)
**Preconditions:** section 8 inputs (PAPER S6 enabled + service principal, Main Route A endpoints/PAPER URL, ownerSubLogin/sourceId, test strategy registered `STR-` and PAPER-activated via Kuber four-eyes, Vega B-1 mapping verified by operator, source inputs/contract sign-off, callback secret/network allowlist).
Tasks:
1. Enable flags only in PAPER test environment/allowlist after written sign-off; never enable production/live.
2. Run positive path: real/labelled PAPER source event → SF evaluation/eligibility → canonical push mapping exists → signal accepted by Main Kuber Alpha → Middleware Rulebook/Risk → Vega PAPER → return events/callback/status reconciliation → SF read-only feedback.
3. Failure drills: unapproved/unmapped/inactive strategy, invalid owner/source, idempotency conflict, Main/Middleware timeout/503, downstream Rulebook/Risk reject, callback duplicate/replay/gap, no direct fallback verified; correlation IDs captured.
4. Evidence: `docs/route-a/evidence/` PAPER samples, redacted payloads, canonical mappings, callback/reconciliation evidence, per-source status/blockers, no-live/no-production confirmation.
5. Update finding status only against closure requirements (section 9); final completion report and sign-off request.
**Exit:** PAPER E2E evidence accepted; findings updated honestly; production/live/Gate 4 untouched.

---

## 7. Test strategy and commands

| Layer | Scope |
|---|---|
| Unit | config/flags/production refusal; service-auth exact vectors; S6 payload/ack/status/error mapping; DTO/validator/oversize/unknown fields; eligibility gate; producer mapping; callback verifier/processing; sequence/gap; reconciliation; source adapters |
| Contract | local mock S6 push server (matches actual KA validator/controller/auth contract); local mock Route A Main server (all RC1 statuses/outcomes); mock signed callback sender; provider fake servers for Aalap/HTTP |
| Integration | new Prisma migrations on scratch PostgreSQL; outbox worker concurrency/lease; callback DB dedupe/nonce; reconcile; no legacy regression |
| Security | signature/timestamp/nonce/tamper/raw body; secret redaction; SSRF/webhook vault; CSRF/throttle; production refusal; architecture guard no execution/Vega/order path |
| Regression | existing backend **685 passed / 63 skipped** (reference), frontend **476 passed** (reference), tsc clean, help coverage, ops config, integration suites |
| PAPER E2E | only Sprint 8 with external inputs; no simulation counted as real connector/finding closure |

Reference commands:
```powershell
# backend
cd backend
npx tsc --noEmit
npx vitest run --maxWorkers=2
# optional scratch DB integration when TEST_DATABASE_URL is set
# frontend
cd frontend
npx tsc --noEmit
npx vitest run --maxWorkers=2 --testTimeout=120000
# after help changes
npm run build:help-pdf
# read-only readiness (not a substitute for tests)
cd backend
npm run verify:readiness
```

---

## 8. External inputs / blockers (do not block coding; track from Sprint 0)

| # | Input needed | Needed by | Fallback until supplied |
|---|---|---|---|
| E1 | PAPER S6 push enablement `StrategyFactory:PushEnabled=true`, service principal/secret (PO-9), test `ownerSubLogin`, test `sourceId`; health/status verification | Sprint 1 tests / Sprint 8 | Local mock S6 server; flags OFF |
| E2 | Main Kuber Alpha Route A endpoints per RC1 (`POST /api/v2/route-a/signals`, `GET .../status`), PAPER base URL | Sprint 3 / Sprint 5 / Sprint 8 | Local mock Route A server; flags OFF |
| E3 | Owner/Sub Login & source mapping rules; `externalStrategyId` convention confirmation; mapping of 27 strategies/72 definitions | Sprint 1-2 | Config/mapping table + PAPER allowlist empty; no guesses |
| E4 | Source-owner APIs/credentials/contracts for Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners | Sprint 4 / Sprint 8 | Labelled PAPER test source; `BLOCKED_OWNER` in matrix |
| E5 | PAPER test strategies/expected Rulebook/Risk outcomes; source event examples | Sprint 7/8 | Existing 27 strategies as candidates pending owner selection |
| E6 | Formal RC1 acceptance/`PAPER_APPROVED` + contract change sign-off | Sprint 6/8 | Keep `ROUTE_A_CONTRACT_STATUS=TBD`; never self-set SIGNED |
| E7 | Callback secret/key choice, callback network allowlist, reconciliation expectations | Sprint 5/8 | Local signed callback simulator |
| E8 | Kuber identity/Vega mapping confirmation: KA Phase 2 provides explicit operator mapping (no auto-map of 27; no auto Sub Login); confirm PAPER test mapping | Sprint 1/2/8 | Keep mapping absent/unmapped; no signal emission |

Kuber Phase 1 observation data plane and Phase 2 identity/AI guardrails are already implemented in the Kuber repository (per AGENTS/phase docs); SF Route A must align with their contracts (strategy identity/mapping explicit operator allocation; AI categories/actions rejected; canonical definitions must include valid adjustment plan/risk policy for future activation). SF does not modify Kuber.

---

## 9. Finding closure matrix (from prompt)

| Finding | After SF Sprints 0-7 (pre-PAPER) | Closure requirement |
|---|---|---|
| SF-01 | OPEN/PARTIAL; connector matrix + labelled test source + Aalap path/blockers | Real source connectors/evidence + PAPER flow; test source alone not enough |
| SF-02 | PARTIAL → closure only after Route A signal feed PAPER E2E | SF signal request → Main Kuber Alpha verified in PAPER |
| SF-03 | OPEN until Main→Middleware Route A chain PAPER E2E | Full PAPER chain to Vega and return |
| SF-04 | PARTIAL → closure after S6 push + mapping reconciliation PAPER verified | Canonical `STR-` mapping/status reconciliation; legacy/72 definitions reconciled |
| ADM-03 / MKA-03 | PARTIAL contribution only | Canonical mapping consistency; no duplicate registry/identity conflict (Kuber-led) |
| RET-02 | OPEN → partial after callback coded | Route A return events consumed/verified in PAPER |
| Stage 2 boundary | Preserved | No execution/order/trading UI/transport added in SF |

---

## 10. Deliverables mapping (prompt section 10)

| Deliverable | Sprint |
|---|---|
| Branch/PR small commits | Sprint 0 onward |
| Prisma migration(s) + rollback for canonical push/signal outbox/status/callback idempotency | Sprints 1, 2, 5 |
| Canonical S6 push client/outbox/status mapping + tests | Sprint 1 |
| Route A signal producer/client/outbox/status + source evaluation/connectors or blocker matrix | Sprints 2, 3, 4 |
| Route A signed callback consumer + reconciliation + ops/status APIs | Sprint 5 |
| Configuration/flag docs + `.env.example` placeholders + runbook/rollback | Sprints 0, 6 |
| Tests unit + contract + regression + PAPER evidence + architecture guard proof | Sprints 1-8 |
| `docs/route-a/` evidence pack + final completion report | Sprints 0, 7, 8 |

---

## 11. Risks, mitigations and rollback

| Risk | Mitigation |
|---|---|
| Dirty/uncommitted baseline loses work or conflates changes | Owner-approved checkpoint/snapshot + dedicated branch before changes; small commits; no destructive reset |
| Enabling Route A accidentally in production/live | All flags OFF default; `ROUTE_A_ENV=PAPER` + non-production check; startup refusal; tests; no auto sign-off values |
| Sending signals for unmapped/unapproved strategies | Eligibility gate double-checked at producer + worker; mapping required; PAPER allowlist; return reject handling |
| Duplicate signals/orders on timeout/retry | Stable `signalId`/`idempotencyKey` persisted before send; retries reuse key; unknown → status query; no new key/fallback |
| Secret leakage in logs/status/evidence | Vault/env only; redaction tests; status returns masked booleans; scan evidence before save |
| Coupling/regression to legacy sync | Separate canonical tables/worker; keep legacy endpoints/tests; feature flags; compatibility tests |
| Scope creep into execution/trading UI | Architecture guard; explicit out-of-scope list; code review checklist |
| External PAPER inputs late | Mocks/flags OFF; Sprint 8 external-gated; report honest blockers; never fabricate connections/closure |
| Approval/definition hash mismatch vs Kuber S6 | Align `definitionSha256`, fingerprint and approval evidence with Kuber validator via contract tests/questions E1/E3/E5 |

**Rollback:** set all `ROUTE_A_*` flags false/`DISABLED` → workers/endpoints inactive, prior authoring/legacy sync unchanged. Migrations additive (no destructive rollback; leave tables unused if needed). No direct execution fallback exists to remove.

---

## 12. Proposed owners / milestones (confirm before Sprint 0)

- Strategy Factory component owner / alternate: **TBD - programme owner to confirm**.
- Milestones: WP1 code complete **~16 Jan 2027**; WP2 code complete **~30 Jan 2027**; WP3 code complete **~12 Feb 2027**; WP4 code complete **~20 Feb 2027**; WP6 internal evidence **~05 Mar 2027**; PAPER E2E/closure **external-gated (target programme Phase 2 Sprint 4 / Phase 4 Sprint 6 calendar)**.
- Contract/sign-off questions to resolve early: section 8 E1/E3/E5/E6/E7/E8 (ownerSubLogin/source mapping, `definitionSha256` scope, approval evidence mapping, callback secret/service id, PAPER test strategies, formal RC1 sign-off).

---

## 13. Sprint 0 immediate checklist (on approval)

1. [ ] Owner approval to start Sprint 0; safe baseline checkpoint + branch `feature/route-a-alignment`.
2. [ ] Re-run/record baseline tests (`tsc`, backend/frontend vitest, optional scratch integration, `verify:readiness`).
3. [ ] Create `docs/route-a/{BASELINE,ROUTE_A_GAP_ANALYSIS,SOURCE_CONNECTOR_MATRIX,CONTRACT_V1_RC1_RESPONSE,PAPER_TEST_STRATEGY_PLAN,ACKNOWLEDGEMENT}.md` (link audit + plan).
4. [ ] Implement Route A config/flags skeleton, production refusal, `.env.example` placeholders, read-only status stub + tests (all flags OFF).
5. [ ] Send section 8 external input requests and log responses/blockers.
6. [ ] Confirm named owner/alternate and proposed sprint dates; then proceed to Sprint 1.

**Confirmation:** planning does not enable any external routing. Implementation Sprints 0-7 are PAPER-only, flags OFF, no production deploy/live orders, no direct Vega/order path in Strategy Factory, no Kuber Alpha/Vega modifications, no fabricated source connections, no finding closure without required PAPER evidence.
