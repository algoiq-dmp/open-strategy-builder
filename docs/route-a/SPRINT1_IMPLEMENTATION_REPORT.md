# Route A Alignment - Sprint 1 Implementation Report (WP1 Canonical Strategy Push)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment` (created from baseline HEAD `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c`; pre-existing dirty working tree preserved)
**Scope:** Sprint 1 / WP1 - Canonical Strategy Push (S6 contract) + shared service-auth signer + Route A config/flags skeleton + additive migration + tests.
**Boundaries:** PAPER-only, all Route A flags default OFF; no strategy activation/deployment; no orders; no Vega/Middleware/broker calls; no Kuber Alpha/Vega source/config/database changes; Gate 4 remains NOT SIGNED.

---

## 1. Delivered

### 1.1 Shared service-to-service HMAC signer
- New: `backend/src/common/service-auth/service-auth.ts`
  - `buildServiceAuthHeaders` / `buildServiceAuthSignature` / `sha256HexBody`: exact canonical `METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce` + `X-Service-Id`, `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature`.
  - `buildKuberAlphaServiceHeadersFromEnv` keeps legacy fallback-to-null behaviour for existing sync callers.
- Refactored `backend/src/modules/strategy-sync/strategy-sync.service.ts` `buildKuberAlphaServiceHeaders` to delegate to the shared helper; existing exports/signature/behaviour unchanged; existing `strategy-sync.spec.ts` passes.
- No human JWT fallback in the new Route A S6 client (service-HMAC only).

### 1.2 Route A config / safety flags (all default OFF)
- New: `backend/src/modules/route-a/route-a.config.ts`
  - Flags: `ROUTE_A_CANONICAL_PUSH_ENABLED`, `ROUTE_A_SIGNAL_FEED_ENABLED`, `ROUTE_A_SOURCE_INTAKE_ENABLED`, `ROUTE_A_RETURN_CALLBACK_ENABLED`, `ROUTE_A_RECONCILIATION_ENABLED` (all default false).
  - Guards: `ROUTE_A_ENV=PAPER` required when any flag enabled; `ROUTE_A_PAPER_ONLY=true`; production refusal (`NODE_ENV=production`); `KUBER_ALPHA_BASE_URL` absolute URL and HTTPS outside loopback; `KUBER_ALPHA_SERVICE_SECRET` required; `KUBER_ALPHA_SERVICE_ID=strategy-factory`; path prefix `/api/`; owner pattern validation and non-loopback/dev checks.
  - Fail closed for flags whose implementation belongs to later sprints (signal/source/callback/reconciliation flags enabled in this build produce `ROUTE_A_FLAG_NOT_IMPLEMENTED`).
  - Public status view masks secret (`hasServiceSecret` boolean only) and reports configuration errors.
- `.env.example` updated with Route A placeholders (no real secrets).

### 1.3 Prisma migration and models (additive)
- New migration: `backend/prisma/migrations/20270101000000_route_a_canonical_push/migration.sql`
- New models in `backend/prisma/schema.prisma`:
  - `RouteAStrategyMapping`: `strategyId` unique, stable `externalStrategyId` (`SF-STRAT-<uuid>` default convention), `ownerSubLogin`, optional `sourceId`, `canonicalStrategyId` unique, `configVersion`, `kuberStrategyStatus`, `mapStatus`, `kuberFingerprint`, approval fields, last pushed version/hash/status/error timestamps.
  - `RouteACanonicalPushOutbox`: operation POST/PUT, definition version/SHA/fingerprint, payload/payloadHash, status PENDING/PROCESSING/SENT/ACK_PENDING/ACK_REJECTED/FAILED/DEAD_LETTER, ack/reason/canonicalStrategyId/configVersion/idempotentReplay, attempts/nextAttemptAt/lastError/correlation, unique `(strategyId, definitionSha256, operation)`.
- Legacy `StrategySyncOutbox` / `StrategyImportLink` untouched.
- Verified `prisma validate` pass; migration applied **from zero on a temporary scratch database** via `prisma migrate deploy` (all 22 migrations applied, tables inspected, scratch DB dropped); generated Prisma client successfully; additive migration applied to local dev DB (`kuber_alpha`) only, not production.
- Prisma client generated to `node_modules/@prisma/client` after stopping the local API briefly; API restarted from runtime ecosystem.

### 1.4 Route A canonical push service and endpoints
- New module: `backend/src/modules/route-a/` (`route-a.module.ts`, `route-a.config.ts`, `route-a-approval.ts`, `route-a-canonical-push.service.ts`, `route-a.controller.ts`, `route-a.dto.ts`), wired in `AppModule`.
- Approval/current-hash gate (`route-a-approval.ts`):
  - Recomputes the exact Strategy Testing current config hash using stored/derived safety config and `computeStrategyTestingHash`; selects latest current-hash `StrategyReleaseApproval` without side effects.
  - Maps release status → S6 `approvalStatus`: `LIVE_APPROVED`/`PAPER_APPROVED` → `APPROVED`; `BLOCKED`/`REVOKED` → `REJECTED`; otherwise `PENDING`. Only `APPROVED` strategies are enqueued/pushed as `APPROVED`; approval evidence ref = `sf-release-approval:<approvalId>:<hashPrefix>`.
- Canonical push payload builder:
  - Uses existing `buildCanonicalEnvelope` + latest manual rule template; strict S6 `strategy-factory-push-v1` root keys only: `externalStrategyId`, `name`, `version`, `ownerSubLogin`, `originModule: STRATEGY_FACTORY`, optional `sourceId`, `approvalStatus`, optional `approvalEvidenceRef`, `canonicalDefinition`, `definitionSha256`, `effectiveFromUtc`, optional `notes`.
  - Deterministic canonical JSON, `definitionSha256` over canonical definition, fingerprint matching Kuber's `version|definitionSha256|canonicalDefinitionJson`.
  - POST for first push; PUT `/api/v2/strategy-factory/strategies/{externalStrategyId}` once canonical mapping exists; body externalStrategyId matches route; no activation/deploy.
- Mapping management:
  - `PUT /api/route-a/strategies/:strategyId/mapping` (admin/trader, audit) validates `ownerSubLogin` `^K[0-9]{2}-[0-9]{2}$` (or `ROUTE_A_DEFAULT_OWNER_SUB_LOGIN`), optional `sourceId`, creates mapping with stable `externalStrategyId`; immutable `externalStrategyId` after `canonicalStrategyId` assigned.
- S6 client / outbox worker:
  - `RouteACanonicalPushService`: transactional-style outbox (persist before send, claim with `updateMany`, stale PROCESSING lease recovery, retryable/backoff + dead-letter, manual retry).
  - ACK handling: `ACCEPTED` → SENT + stores `canonicalStrategyId`, `configVersion`, status `REGISTERED_INACTIVE`, `kuberFingerprint`, mapping update, `idempotentReplay`; `PENDING` → ACK_PENDING; `REJECTED` → ACK_REJECTED with reason code/message; HTTP 2xx malformed ack → ACK_REJECTED; HTTP 4xx permanent → ACK_REJECTED; 408/425/429/5xx/network → FAILED/backoff/dead-letter.
  - Signed `GET /api/v2/strategy-factory/strategies/{id}/status?ownerSubLogin=...` (signature canonical path excludes query), `GET /api/v2/strategy-factory/health` signed, reconciliation across mappings, no secrets in status.
  - Worker start on module init only when `ROUTE_A_CANONICAL_PUSH_ENABLED=true` and not test/VITEST or `ROUTE_A_WORKER_DISABLED=true`; default OFF means no network activity.
  - HTTP timeout 10 s default (`ROUTE_A_TIMEOUT_MS`), service headers, `Idempotency-Key: route-a-push-<outboxId>`, `X-Correlation-Id`.
- Controller endpoints (JWT auth, roles):
  - `GET /api/route-a/status`, `GET /api/route-a/mappings`
  - `PUT /api/route-a/strategies/:strategyId/mapping`
  - `GET /api/route-a/canonical-push/status`
  - `POST /api/route-a/canonical-push/strategies/:strategyId/enqueue`
  - `POST /api/route-a/canonical-push/process`
  - `POST /api/route-a/canonical-push/:outboxId/retry`
  - `POST /api/route-a/canonical-push/strategies/:strategyId/refresh-status`
  - `POST /api/route-a/canonical-push/reconcile`
  - `GET /api/route-a/canonical-push/remote-health`
- Hooks (best-effort, only when canonical push flag enabled; never block/fail saves/approvals/activate):
  - `StrategiesService.tryEnqueueSync` also enqueues Route A canonical push after strategy mutations.
  - `StrategyTestingService.approvalAction` also enqueues after `PAPER_APPROVE`/`LIVE_APPROVE` reaching `PAPER_APPROVED`/`LIVE_APPROVED`.
- Legacy S6/Route A boundary: no order/Vega/broker/execution code added; no direct Middleware calls.

---

## 2. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| New tests `route-a-canonical-push.spec.ts` | **19 passed** (service-auth vectors/compat, config/prod refusal, payload strict keys/hashes/fingerprint, approval mapping/current-hash, mapping validation/immutability, enqueue eligibility/idempotency/PUT switch, default owner mapping, real HTTP mock server for POST signed headers + ACK ACCEPTED→SENT/mapping, PUT + idempotent replay, ACK PENDING/REJECTED, HTTP 400 permanent, HTTP 503 retry→dead-letter, signed status GET excluding query, health/retry/status secret masking) |
| Existing `strategy-sync.spec.ts` | 11 passed |
| Targeted regression set (9 files incl. strategies, strategy-testing, governance, ops, canonical, shared services) | **104 passed** |
| Full backend unit suite | **63 files passed / 11 skipped; 706 passed / 63 skipped** (exit 0; includes 19 new tests) |
| Scratch DB migration from zero | `prisma migrate deploy` **all 22 migrations applied**, `RouteA*` tables verified, scratch DB dropped |
| Local migration + client generation | Local `kuber_alpha` migration applied additively; Prisma client generated; API restarted (PM2 pid 43312) |
| Live API checks | `/api/health` 200; `/api/health/ready` 200; `GET /api/route-a/status` authenticated **200** with `environment: DISABLED`, all flags false, `configurationErrors: []`, 0 mappings/outbox, **no secret value**; unauthenticated route `401` |
| Governance/readiness unchanged | `npm run verify:readiness` **14/14 pass** (exit 0); 27 strategies/approvals/sync state unchanged; no activation/orders; Gate 4 NOT SIGNED |

---

## 3. Pending / not in Sprint 1 (as planned)

- PAPER S6 enablement on Kuber (`StrategyFactory:PushEnabled=true`), service-principal PO-9 secret/owner Sub Login/test sourceId, and formal RC1 sign-off remain external blockers (section 8 of sprint plan). Flags remain OFF; only local mock-server tests exercised the S6 client.
- Kuber Alpha still has no `api/v2/route-a` endpoints (Sprint 2/3 work builds DTO/outbox/client against local mock).
- Sprint 2 - Route A signal DTO/eligibility/producer/outbox migration; Sprint 3 - signal client/worker; Sprint 4 - source intake; Sprint 5 - return callback/reconciliation; Sprint 6 - security/ops/UI/help; Sprint 7 - internal evidence; Sprint 8 - PAPER E2E (external-gated).
- No frontend UI/help change in Sprint 1 (status API only); no production deploy; no Kuber Alpha/Vega files modified.
- `definitionSha256` scope / approval-status semantics / owner mapping convention should be confirmed with Kuber owner during contract sign-off (implemented per current RC1/S6 reading: canonical JSON of `definition`; PAPER_APPROVED + LIVE_APPROVED mapped to APPROVED for REGISTERED_INACTIVE registration; stable `SF-STRAT-<strategy.id>`).
