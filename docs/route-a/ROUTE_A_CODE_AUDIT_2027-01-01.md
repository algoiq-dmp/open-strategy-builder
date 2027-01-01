# Strategy Factory Route A Alignment - Code Audit & Gap Analysis

**Date:** 01 Jan 2027
**Authoritative prompt studied:** `C:\Users\DARSHAN\Downloads\STRATEGY_FACTORY_AI_DEVELOPER_IMPLEMENTATION_PROMPT_ROUTE_A_MIDDLEWARE.md` (v1.0)
**Companion plan:** `docs/route-a/ROUTE_A_SPRINT_PLAN_2027-01-01.md`
**Companion programme docs:** `PLATFORM_ALIGNMENT_MASTER_PLAN.md`, `PLATFORM_ALIGNMENT_NOTICE.md`

**Audit mode:** read-only source audit (Strategy Factory repository + read-only inspection of the existing Kuber Alpha S6 push contract code). No application code, database, config, credential, strategy, approval, sync or deployment state was changed. PAPER-only / Gate 4 NOT SIGNED / no live orders.

---

## 1. Scope and baseline

| Item | Value |
|---|---|
| Repository audited | `E:\algo strategy builder` (Strategy Factory / OSF) - whole backend (`backend/src`), Prisma schema/migrations, frontend (`frontend/src`), scripts, `.env.example`, tests, help data |
| External contract read-only check | `E:\Kuber Alpha080826_Rohit\KuberAlpha_Deployment_Package`: `StrategyFactoryPushController.cs`, `StrategyFactoryPushService.cs`, `StrategyFactoryModels.cs`, `ServiceAuth.cs`, `ServiceAuthMiddleware.cs`; Route A endpoint search |
| Git branch / HEAD | `master` / `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c` (working tree dirty: ~365 paths, no commit made) |
| Recorded recent test baseline (prior session, 01 Jan 2027) | Backend unit **685 passed / 63 skipped** (exit 0); frontend **52 files / 476 passed** (exit 0); backend/frontend `tsc --noEmit` clean; scratch integration **11 suites / 63 tests**; help coverage **16/16**; ops config **8/8**; live `verify:readiness` **14/14** |
| Live governance state (not changed) | 27 strategies READY / 0 ACTIVE; approvals 27 `LIVE_APPROVED` (release approval only); readiness 99.1 avg, 0 capped, outbox SENT 27, links IMPORTED 27; Gate 4 NOT SIGNED |
| Route A flags in env today | None (`ROUTE_A_*` absent in code, `.env.example` and `.env.local`) |
| Route A code/tables today | **None** - zero matches for `route-a`, `RouteA`, `ownerSubLogin`, `canonicalStrategyId` in `backend/src`; no Route A Prisma model/migration; no Route A UI or help article |

**Baseline note:** the existing working tree is dirty/uncommitted; Sprint 0 must first freeze a baseline snapshot/branch without destructive resets before any Route A implementation. Recorded test counts above are reference evidence and must be re-run on the frozen branch as WP0 baseline evidence.

---

## 2. Executive summary

The Strategy Factory side of Route A is **not implemented** in the current codebase. Important building blocks exist and are reusable, but they are wired only for **authoring, validation, testing, canonical definition export and legacy import-sync** - not for S6 canonical push, Route A signal publication, input-source routing, or return-flow consumption.

| Required Route A capability | Current state | Verdict |
|---|---|---|
| S6 canonical strategy push (`/api/v2/strategy-factory/strategies`) client/outbox/mapping | No code, no tables, no flags. Legacy `/api/v1/strategy-imports` sync only | **NOT IMPLEMENTED** |
| Route A signal request producer + Main Kuber Alpha client/outbox | No code, no tables, no flags. Rule evaluator is observe-only | **NOT IMPLEMENTED** |
| Input-source ingestion → SF evaluation → Route A | External-source **configuration only** (Stage 2 removed signal ingestion/instances). Provider adapters + vault exist | **PARTIAL FOUNDATION / NOT WIRED** |
| Route A signed return callback + reconciliation | No callback/return tables/endpoints. Existing ServiceAuth verifier + raw body pattern reusable | **NOT IMPLEMENTED** |
| Shared service-auth signer/verifier | `buildKuberAlphaServiceHeaders` exists (outbound), `ExecutionServiceAuthService` verifies signed callbacks; no generic shared module | **REUSABLE, NEEDS EXTRACTION** |
| Read-only Route A UI/ops visibility | Readiness page covers legacy sync only; no Route A status; no help/docs | **NOT IMPLEMENTED** |
| No direct Vega/order path in SF | Confirmed: no order placement/execution transport code; legacy `risk-config` executionPolicy metadata and read-only Vega connectivity probe remain | **BOUNDARY HOLDS - ADD ARCHITECTURE GUARD** |

---

## 3. Detailed current-state audit

### 3.1 Strategy identity, versions, ownership and approval
Evidence files: `backend/prisma/schema.prisma` (`Strategy`, `StrategyReleaseApproval`, `StrategyImportLink`, `ExternalStrategyMapping`, `StrategyRuleTemplate`), `backend/src/modules/strategies/*`, `backend/src/modules/risk-governance/risk-governance.service.ts`, `backend/src/modules/strategy-testing/*`.

- `Strategy.id` is a UUID; `version` is a string (e.g. `1.0.0`); `status` (DRAFT/READY/ACTIVE), `riskGovernanceStatus`, `riskGovernance` JSON, `provenance` JSON exist.
- **No fields/table for** stable `externalStrategyId` convention (prompt example `SF-STRAT-...`), `canonicalStrategyId` (`STR-xxxxxx-Kxx-yy`), `ownerSubLogin` (`Kxx-yy`), `configVersion`, or Route A source binding. Existing IDs remain as-is; new mapping tables/columns are required.
- Approval evidence exists in `StrategyReleaseApproval` (`releaseStatus` TESTING/PAPER_APPROVED/LIVE_APPROVED/BLOCKED, developerSignoff, qaApproved, paperTradingVerified, releaseApproved actor/time, `configHash`) and `RiskGovernance` (`approvalStatus`, GO/NO-GO report, `assertPublishable`). Current live DB: 27 `LIVE_APPROVED`.
- Legacy Kuber mapping lives in `StrategyImportLink` (`kuberAlphaStrategyId`, `kuberAlphaVersion`, `lastImportStatus`, etc.) created by `strategy-sync`; not the Ka2 `STR-` canonical registry.
- Save hooks: `StrategiesService` calls `tryEnqueueSync(strategyId, 'STRATEGY_SAVED')` after create/update/copy, and `'STRATEGY_STATUS_CHANGED'` when status changes; it also calls `riskGovernance.onStrategySaved`. There is no hook on approval grant to trigger canonical push yet.

### 3.2 Legacy strategy sync (can be preserved; not the S6 contract)
Evidence: `backend/src/modules/strategy-sync/strategy-sync.service.ts` (778 lines), `strategy-sync.controller.ts` (70 lines), `strategy-sync.module.ts`; Prisma `StrategySyncOutbox`, `StrategyImportLink`.

Existing behavior:
- Transactional outbox `StrategySyncOutbox` (UNIQUE `strategyId + snapshotHash + eventType`; statuses PENDING/PROCESSING/SENT/FAILED/DEAD_LETTER; attempts/backoff up to 300 s; max attempts 5).
- Worker interval `STRATEGY_SYNC_INTERVAL_MS` (default 15 s) started on module init unless `VITEST` / `STRATEGY_SYNC_WORKER_ENABLED=false`; claim via `updateMany` with stale lease recovery.
- Sends to **`POST {KUBER_ALPHA_BASE_URL}/api/v1/strategy-imports`** with `Idempotency-Key: <outbox.id>`, `X-Correlation-Id: sf-sync-<outbox.id>`, and service HMAC headers if `KUBER_ALPHA_SERVICE_SECRET` is set (`buildKuberAlphaServiceHeaders`, canonical `METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce`), otherwise legacy JWT login fallback.
- Reconcile to legacy **`/api/v1/strategy-sync/reconcile`**; updates `StrategyImportLink`; does not overwrite ACTIVE versions (legacy contract).
- Routes: `GET /api/strategy-sync/status`, `POST /api/strategy-sync/outbox/process`, `POST /api/strategy-sync/outbox/:id/retry`, `POST /api/strategy-sync/outbox/enqueue/:strategyId`, `POST /api/strategy-sync/remediate/version-conflicts`, `POST /api/strategy-sync/reconcile`.
- Uses `buildCanonicalEnvelope` from `modules/strategies/canonical-strategy.ts` and stores `{ schemaVersion, documentType, snapshotHash, definition, runtimeConfig? }` in outbox payload.

**Gap:** no S6 push client/outbox/mapping/status; no canonical `STR-` ID reconciliation; no separation between legacy import-sync status and canonical push status. Must keep legacy intact during transition and add separate canonical push tables/worker/status.

### 3.3 Canonical strategy export
Evidence: `backend/src/modules/strategies/canonical-strategy.ts` (`buildCanonicalEnvelope`, `CanonicalEnvelope`, schema `1.0`, `documentType: CANONICAL_STRATEGY_DEFINITION`, `sha256Hex`, `canonicalJson`), `canonical-strategy.exporter.ts` (`CanonicalStrategyExporter`), route `GET /api/strategies/:id/canonical`.

- `definition` contains `strategyId` (SF UUID), `strategyName`, `strategyVersion`, family, instrument (underlying/exchange/segment/expiry), legs (per-leg strike/stop/exit/risk fields, hedge/adjustment flags), entry rules, risk policy/governance, adjustmentPlan, etc. Export is strict and fails closed on invalid/ambiguous fields.
- **Gap:** no S6 request mapper (`externalStrategyId`, `name`, `version`, `ownerSubLogin`, `sourceId`, `approvalStatus`, `approvalEvidenceRef`, `canonicalDefinition`, `definitionSha256`, `effectiveFromUtc`, `notes`); no canonical JSON fingerprint matching Kuber's fingerprint rule (`version|definitionSha256|canonicalDefinitionJson`). Note Kuber `definitionSha256` is a 64-hex sha256; need confirm whether SF hashes the canonical `definition` or full envelope - contract question/decision.

### 3.4 Route A signal production / rule evaluation
Evidence: `backend/src/modules/rule-evaluator/` (`rule-evaluation.service.ts`, `rule-tree.evaluator.ts`, `exit-stop.evaluator.ts`, `indicators.ts`, `observation.ts`, `live-observation.ts`, controller), `backend/src/modules/market-data/lakshmi-live.service.ts`, `StrategyEvaluationLog` model.

- Observe-only evaluator supports 25 fields / 9 operators, indicators (SMA/EMA/RSI/MACD/Bollinger/ATR/HV), stop-loss/exit/disable evaluation; returns `EvaluationResult` with `verdict` (`ENTRY|EXIT|HOLD|DISABLED|INSUFFICIENT_DATA`), `entryMatched`, `stopTriggered`, `exitTriggered`, trace, missing inputs; persists `StrategyEvaluationLog` with `mode: OBSERVE_ONLY`; `executed: false` always.
- `evaluateStrategyLive` builds observation from current Lakshmi WS snapshot (quotes + ATM options), fails closed on stale/disconnected/missing quote; `POST /api/rule-evaluator/strategies/:id/evaluate`, `/evaluate-live`, reads evaluations, `/capabilities`.
- **Gaps:** no normalization from source event/request to observation/evaluation → `RouteASignalRequest`; no signal envelope builder (`signalId`, `idempotencyKey`, `correlationId`, `signalType`, side/exchange/segment/symbol/token/quantity/orderType/product/validity/price/triggerPrice/legId, strategyContext); no eligibility gate against canonical mapping/approval/source allowlist; no persistence/outbox; no Main Kuber Alpha client; no signal status; no `RouteA` tables; no max 64 KB/unknown-field rejection logic; no retry/backoff/unknown-outcome reconciliation.

### 3.5 External source ingestion and adapters (SF-01 support)
Evidence: `backend/src/modules/external-source/` (18 files), `backend/src/modules/engine-registry/`, `backend/src/modules/market-data/`, Prisma `ExternalSourceConnection`, `ExternalStrategyCatalog`, `StrategyRuleTemplate`, `StrategyRuleTemplateVersion`, `ExternalStrategyMapping`.

- **Active Stage 2 scope:** external sources are configuration only. Controller exposes list/create/get/update/delete/rotate credentials/enable/disable/test-connection/sync catalog/list catalog/list mappings/bind/unbind. Header comment confirms runtime signal ingestion, instances and execution were retired (Stage 2).
- **Tables dropped/absent:** no `ExternalSignalRecord`, `StrategyInstance`, `StrategyInstanceLeg`, `ExternalTradeReferenceMapping`, `StrategyIdSequence` in current Prisma schema; no signal ingestion service/controller.
- **Reusable assets:** `CredentialVaultService` (AES-256-GCM sealed credentials, AAD source id, key rotation), `url-safety.ts` (SSRF validation), `ProviderContextService`, `ProviderAdapterRouter`, `HttpProviderAdapter` (declarative endpoints/mappings, JWT/OAuth2/API key auth, webhook HMAC/SHARED_SECRET helpers, listSignals/parseSignal), `AalapProviderAdapter` (741 lines: Aalap login + `x-bypass`/device-bound User-Agent, JWT cache, catalog RPT-23, `listSignals` TALK-01 closed calls, `parseSignal`, `splitWebhookPayloads` for `STRATEGY_ENTRY` webhook + `Unique_S_ID` grouping), risk config validation (`risk-config.ts` includes legacy `executionPolicy` metadata).
- **Provider capabilities today:** strategy catalog discovery + connection test only; no external signal intake route/poller worker/orchestration into evaluation/Route A; no real Stock Options / Spread Watch / Delta Screener connectors or credentials found in SF; generic/poll/webhook paths not exposed.
- **Gap WP3:** add normalized source-event intake (PAPER-labelled manual/test source; webhook/API/poller per provider where owner credentials/contracts exist), reuse adapters/vault/SSRF, map source event → strategy (existing `ExternalStrategyMapping` / `StrategyRuleTemplate.baseStrategyId`) → evaluation → Route A signal request; build `SOURCE_CONNECTOR_MATRIX.md`; record owner blockers for missing sources; never fabricate connections.

### 3.6 Service authentication, callbacks and secrets
Evidence: `backend/src/modules/strategy-sync/strategy-sync.service.ts` (`buildKuberAlphaServiceHeaders`), `backend/src/modules/integration-settings/execution-service-auth.service.ts`, `integration-service-handshake.controller.ts`, `integration-settings.service.ts`, `credential-vault.service.ts`, `backend/src/main.ts` (`rawBody: true`), `backend/src/config/load-env.ts`.

- Outbound S6/Route A signing scheme already implemented as `buildKuberAlphaServiceHeaders` (per-call random nonce, unix seconds, hex HMAC of `METHOD\nPATH\nsha256(rawBody)\ntimestamp\nnonce`; returns null if secret absent). Duplicated call sites in `strategy-sync`, `risk-governance`, `strategies` import it from `strategy-sync`; should be extracted to a shared module without breaking callers.
- Inbound callback verification exists in `ExecutionServiceAuthService` (`buildServiceSignature`, `verify`): raw body hash, timestamp tolerance (default 300 s), timing-safe HMAC, single-use nonce in `IdempotencyRecord` scope `execution-service-nonce`, secrets from Integration Settings or `EXECUTION_SERVICE_SECRET`; does not require/validate `X-Service-Id: kuber-alpha` or a dedicated callback secret; returns specific 503/401/409 codes.
- Public signed endpoint pattern exists (`@Public()` in `IntegrationServiceHandshakeController`, route prefix `api` set in `main.ts`); raw body available. Need analogous `@Public()` callback controller for `POST /api/integration/kuber-alpha/route-a/return-events` and confirm CSRF/throttling exemptions.
- Config: `load-env` loads `.env.local` over `.env`, requires only `JWT_SECRET`; no Route A startup validation. `.env.example` has `KUBER_ALPHA_BASE_URL/USERNAME/PASSWORD/SERVICE_ID/SERVICE_SECRET/TIMEOUT_MS`; no Route A flags. Integration settings stores sealed Kuber credentials and can push runtime env; local `.env.local` has `KUBER_ALPHA_SERVICE_SECRET` present (length non-zero) but Kuber S6 `StrategyFactory:PushEnabled` and PO-9 service-principal provisioning are external and unverified.
- **Gap WP5:** centralize signer/verifier, fail-closed when enabled without secret/base URL, flag validation/production refusal, HTTPS unless loopback dev, timeouts, rate limits/throttle bucket, never leak secrets; route-a callback must not accept human JWT or unsigned bodies.

### 3.7 Database models and migrations
Evidence: `backend/prisma/schema.prisma` (39 models), `backend/prisma/migrations` (21 migrations ending `20261231000000_sprint3_perf_indexes`).

- Relevant existing models: `Strategy`, `StrategySyncOutbox`, `StrategyImportLink`, `ExternalSourceConnection`, `ExternalStrategyCatalog`, `StrategyRuleTemplate`, `StrategyRuleTemplateVersion`, `ExternalStrategyMapping`, `IdempotencyRecord`, `StrategyEvaluationLog`, `StrategyReleaseApproval`, `StrategyTestingRun`, `RiskGovernancePolicy/Audit`, `AuditLog`, `BackgroundJobLease`.
- **No models** for canonical push outbox/mapping, Route A owner/source binding, signal request/outbox/status, return events, reconciliation results, Route A source events.
- Existing migration patterns: UUID/text IDs, additive tables, unique/index naming, Prisma migrations deployed via `migrate deploy`; migrations must be additive with rollback notes (no destructive changes to legacy tables).

### 3.8 Frontend, help and operability
Evidence: `frontend/src/app` (27 route dirs), `frontend/src/lib/menu-data.ts`, `frontend/src/app/readiness/page.tsx`, `frontend/src/api/strategy-sync.ts`, `frontend/src/app/external-sources/*`, `frontend/src/lib/help-topics.ts`, `frontend/src/data/help-page-articles.ts`, `help-page-details.ts`, `__tests__/help-coverage.test.ts`.

- `/readiness` shows legacy readiness scoring, outbox enqueue/retry and sync/import status only; `/external-sources` is configuration/catalog/mapping only (header explicitly says runtime signals handled by Kuber Alpha); `/testing` has approvals; `/connectivity` has engine health/connectivity.
- No Route A mapping/signal/return feedback view/API wrapper/help article.
- Adding any new frontend route requires `PAGE_HELP_TOPICS` + detailed help article (`help-page-articles.ts`), ≥2 `pageHelpDetails` sections (merged to ≥6 sections / ≥1800 chars), PDF/help links checks; `help-coverage.test.ts` enforces this. Prefer extending `/readiness` and `/external-sources` with read-only Route A sections to minimize new route/help surface, or add `/route-a` only with full help/PDF coverage.

### 3.9 Execution boundary / architecture guard
- Confirmed no order placement, cancel/modify, broker or Vega write path in `backend/src` (grep over `orders/place`, `orders/create`, `placeOrder`, `squareoff`, execution transports). Stage 2 removed execution handoff module/routes.
- Residual non-execution artifacts: `external-source/risk-config.ts` still validates legacy template `executionPolicy` (`defaultOrderType`, `transport` VEGA_TALKSTRATEGY/KUBER_ALPHA) as template metadata; `engine-registry/engine-connectivity.service.ts` has a read-only Vega/TalkStrategy connectivity login probe and engine catalog retains Vega documentation; `integration-settings` keeps the legacy signed handshake route. None place orders. WP5 must add an architecture guard test proving Route A/order path contains no direct execution transport and new code never sends signals to Middleware/Vega directly.
- SF must not reintroduce trading/order/position/portfolio execution UI or transports; return-flow data is read-only feedback only.

### 3.10 Kuber Alpha S6 push contract - read-only verification
Evidence (read-only, Kuber Alpha package): `KuberAlpha.Engine/ControlPlane/Ka2/StrategyFactoryModels.cs`, `StrategyFactoryPushService.cs`; `KuberAlpha.Gateway/ControlPlane/StrategyFactoryPushController.cs`; `KuberAlpha.Engine/ControlPlane/ServiceAuth.cs`; `KuberAlpha.Gateway/ControlPlane/ServiceAuthMiddleware.cs`.

Confirmed actual Kuber implementation:
- Routes under `api/v2/strategy-factory`: `POST /strategies`, `PUT /strategies/{externalStrategyId}`, `GET /strategies/{externalStrategyId}/status?ownerSubLogin=`, `GET /health`. Feature flag `StrategyFactory:PushEnabled=false` default (disabled returns 503 `STRATEGY_FACTORY_PUSH_DISABLED`); `CanonicalOnly` option exists default false.
- Push requires **signed service-principal HMAC** (`AuthenticationType == "ServiceAuth"`); controller explicitly rejects human JWT (`403 STRATEGY_FACTORY_SERVICE_AUTH_REQUIRED`). Service auth allowed service id includes `strategy-factory`; headers `X-Service-Id/Timestamp/Nonce/Signature`, canonical `METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce`, unix seconds or ms; nonce replay stored in `ka_service_auth_nonces`; replay window default 300 s.
- Request schema validator: additional root properties rejected 400 `STRATEGY_FACTORY_SCHEMA_INVALID`; required `externalStrategyId` (1-128), `name` (1-200), `version` (1-64), `ownerSubLogin` matching `^K[0-9]{2}-[0-9]{2}$`, `approvalStatus` in APPROVED/PENDING/REJECTED, `canonicalDefinition` JSON object, `definitionSha256` 64 hex, `effectiveFromUtc` ISO; optional `originModule` must equal `STRATEGY_FACTORY`, `sourceId` (<=128), `approvalEvidenceRef` (<=512), `notes` (<=2000). Fingerprint = sha256(`version|definitionSha256|canonicalDefinitionJson` canonicalised).
- Source validation: if `sourceId` supplied it must exist for owner Sub Login and be active (`SOURCE_NOT_FOUND` 404, `SOURCE_SUB_LOGIN_MISMATCH` 403, `SOURCE_NOT_ACTIVE` 409; existing mapping with different source rejects `SOURCE_MISMATCH`). Ack fields include `ack` ACCEPTED/PENDING/REJECTED, `reasonCode` (e.g. `REGISTERED_INACTIVE`, `EXTERNAL_VERSION_CONFLICT`, `EXTERNAL_VERSION_ALREADY_REGISTERED`, `IDEMPOTENT_REPLAY`, `FACTORY_APPROVAL_PENDING`), `canonicalStrategyId`, `configVersion`, `idempotentReplay`, `status`, `reasons`, `strategyStatusNote`. Approved strategies register `REGISTERED_INACTIVE` only; no activation/deploy/order.
- Status endpoint returns `{found, externalStrategyId, ownerSubLogin, canonicalStrategyId, externalStrategyVersion, configVersion, strategyStatus, mapStatus, fingerprint, customerId, updatedAtUtc}`.
- **Kuber Alpha has no Route A Main API endpoints yet** (no `api/v2/route-a` / RouteA matches in KA source). The RC1 `POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`, return-event delivery and reconciliation are external blockers (Kuber Sprint 2/4).

### 3.11 Test coverage today
- Existing relevant tests: `backend/src/__tests__/strategy-sync.spec.ts` (outbox/signing/retry/reconcile), `canonical-strategy.spec.ts`, `external-source.service.spec.ts`, `aalap-provider-adapter.spec.ts`, `http-provider-adapter.spec.ts`, `provider-adapter.router.spec.ts`, `external-mapping.service.spec.ts`, `rule-template.service.spec.ts`, `credential-vault.spec.ts`, `ssrf-url-validation.spec.ts`, `rule-evaluator.spec.ts`, `rule-evaluator.integration.spec.ts`, `lakshmi-live.spec.ts`, `risk-governance.spec.ts`, `master-risk-governance-contract.spec.ts`, `strategy-testing-*`, `governance-approval-guard.spec.ts`, `ops-config.spec.ts`, `shared-services.spec.ts`.
- Frontend: `approval-centre.test.tsx`, `strategy-readiness.test.ts`, `external-sources.test.ts`, `help-coverage.test.ts`, `route-coverage-sprint2.test.tsx`, etc.
- **Absent tests:** Route A config/flags/production refusal, S6 push client/outbox/mapping/contract against mock Kuber, Route A DTO/validation/eligibility, signal outbox/client/error catalogue, source intake/webhook verification, return callback signature/replay/dedupe/sequence/gap/reconciliation, architecture guard no direct execution, read-only Route A UI/help.
- Integration tests requiring real PostgreSQL use `TEST_DATABASE_URL` and are skipped otherwise; new route-a integration/contract tests should use local fake HTTP servers + scratch DB patterns already in repo.

---

## 4. Key audit findings

| ID | Severity | Area | Finding | Target sprint |
|---|---|---|---|---|
| RA-A01 | CRITICAL (SF-02/03) | Canonical push | No S6 push client/outbox/mapping; legacy `/api/v1/strategy-imports` sync only | Sprint 1 |
| RA-A02 | CRITICAL (SF-03) | Route A signals | No Route A signal DTO, eligibility gate, producer, outbox or client; rule evaluator is observe-only | Sprints 2-3 |
| RA-A03 | HIGH (SF-01) | Source ingestion | External-source runtime ingestion/signal pipeline removed (Stage 2); adapters/vault reusable but not wired to Route A; listed sources lack connectors/credentials | Sprint 4 |
| RA-A04 | HIGH (RET-02) | Return flow | No signed return-event callback, persisted event store, dedupe/sequence/reconciliation or feedback state | Sprint 5 |
| RA-A05 | HIGH (SF-04/ADM-03 contrib.) | Identity mapping | No ownerSubLogin/sourceId/canonicalStrategyId/configVersion mapping; no automatic Ka2 registration/mapping sync; legacy and canonical registries not reconciled | Sprints 1-2 |
| RA-A06 | MEDIUM | Config/flags | No Route A flags/startup validation/production refusal; `.env.example` has no Route A placeholders | Sprint 0 |
| RA-A07 | MEDIUM | Service auth | Signer helper embedded in `strategy-sync.service.ts`; inbound verifier separate and lacks `X-Service-Id`/callback scope checks; duplication risk | Sprint 1 |
| RA-A08 | MEDIUM | Data model | No Route A Prisma migrations/models for push outbox/mapping, signal outbox, return events, reconciliation | Sprints 1-2-5 (additive) |
| RA-A09 | MEDIUM | Operability/UI | No Route A status/diagnostics API, no read-only Route A UI/help; readiness page only shows legacy sync | Sprints 1-6 |
| RA-A10 | MEDIUM | Security guard | No architecture guard test forbidding direct execution/Vega/order paths from new `route-a` module; legacy metadata remnants exist (non-executing) | Sprint 6 |
| RA-A11 | LOW | Legacy compatibility | No explicit separation/diagnostics for legacy sync vs canonical push reconciliation; hooks on approval grant missing | Sprint 1-2 |
| RA-A12 | LOW | External blocker tracking | PAPER S6 enablement/PO-9, Route A Main API, ownerSubLogin/sourceId test data, source-owner APIs and RC1 sign-off are not yet supplied | Tracked from Sprint 0 |

---

## 5. Reuse inventory (files/symbols to build on)

| Existing asset | Path | Reuse in Route A |
|---|---|---|
| Service HMAC outbound helper | `backend/src/modules/strategy-sync/strategy-sync.service.ts` (`buildKuberAlphaServiceHeaders`) | Extract to shared `common/service-auth` (keep exported wrapper for existing callers/tests) |
| Inbound HMAC verifier | `backend/src/modules/integration-settings/execution-service-auth.service.ts` (`buildServiceSignature`, `verify`) | Reuse/extend for Route A callback with service id allowlist + `route-a-return` nonce scope |
| Public raw-body callback pattern | `backend/src/modules/integration-settings/integration-service-handshake.controller.ts` | Pattern for `POST /api/integration/kuber-alpha/route-a/return-events` |
| Canonical strategy builder | `backend/src/modules/strategies/canonical-strategy.ts` (`buildCanonicalEnvelope`, `canonicalJson`, `sha256Hex`) | S6 `canonicalDefinition`/`definitionSha256` mapper |
| Canonical exporter | `backend/src/modules/strategies/canonical-strategy.exporter.ts` + `GET /api/strategies/:id/canonical` | Approval/config fingerprint source |
| Legacy sync outbox pattern | `backend/src/modules/strategy-sync/strategy-sync.service.ts` | Pattern for claim/backoff/dead-letter workers; keep separate tables |
| Rule evaluator | `backend/src/modules/rule-evaluator/*` + `StrategyEvaluationLog` | Source event → observation → verdict for Route A eligibility/signal context |
| Live observation | `backend/src/modules/rule-evaluator/live-observation.ts`, `market-data/lakshmi-live.service.ts` | Observations for live evaluate; no execution side effects |
| External-source adapters/vault | `backend/src/modules/external-source/provider-adapters/*`, `credential-vault.service.ts`, `provider-context.service.ts`, `url-safety.ts`, `external-mapping.service.ts`, `rule-template.service.ts` | Normalized source intake; secret storage; provider profile routing; mapping to strategy/rule template |
| Integration settings | `backend/src/modules/integration-settings/integration-settings.service.ts` | Kuber Alpha base URL/service key resolution; avoid duplicating vault storage |
| Approval/risk data | `StrategyReleaseApproval`, `RiskGovernanceAudit`, `StrategyRiskGovernanceService.assertPublishable` | Local `APPROVED` eligibility + `approvalEvidenceRef` |
| Idempotency/replay | `IdempotencyRecord` | Nonce replay + optional callback event dedupe (dedicated table preferred for return events) |
| Test/mocks pattern | `strategy-sync.spec.ts`, `connectivity.spec.ts`, `external-source` specs | Mock Kuber S6 push server + mock Route A Main server + fake signed callback sender |

---

## 6. Contract questions / external blockers (track; do not block coding)

1. **PAPER S6 push enablement + PO-9:** Kuber `StrategyFactory:PushEnabled=true` in PAPER, service principal/secret provisioning, owner Sub Login mapping, test source IDs/health/status. Until supplied: mock S6 server + flags OFF.
2. **Route A Main API RC1-draft:** Kuber Sprint 2/4 implementation of `POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`, signed return-event callback delivery, reconciliation; PAPER base URL/TLS/callback network allowlist.
3. **Owner mapping:** how Strategy Factory maps existing strategies to `ownerSubLogin` (`Kxx-yy`) and `sourceId` without self-asserting another customer's identity; confirm `externalStrategyId` convention (`SF-STRAT-<uuid>` proposed), whether `sourceId` is required for each strategy, and how 72 legacy definitions/27 strategies map.
4. **Approval semantics:** confirm SF local “approved” mapping (`LIVE_APPROVED` release approval and/or `PAPER_APPROVED`; risk governance GO/approved) to S6 `approvalStatus=APPROVED`; `approvalEvidenceRef` format expected by Kuber; `effectiveFromUtc` rule.
5. **definitionSha256 scope:** confirm whether Kuber expects SHA-256 of canonical JSON of `canonicalDefinition` (definition object only) or full canonical envelope; align S6 fingerprint tests.
6. **Return callback secret:** confirm shared secret/key ID to use for `X-Service-Id: kuber-alpha` return events (existing service secret vs dedicated callback key) and timestamp units/nonce store expectations.
7. **Source owners:** real APIs/credentials/contracts for Aalap Call (adapter exists for Aalap; live credentials pending), Stock Options, Spread Watch, Delta Screener, other screeners/manual; otherwise record `BLOCKED_OWNER`.
8. **PAPER test strategies & expected Rulebook/Risk outcomes:** which of the 27 strategies/72 definitions are PAPER test candidates; `sourceId`/source event examples; Rulebook/Risk expected outcomes.
9. **Formal contract sign-off:** RC1 acceptance/`PAPER_APPROVED` status + change log before enabling any external PAPER routing.
10. **Programme cadence/dates/owner:** confirm Strategy Factory owner/alternate and dates; align with programme Sprint 4 (Route A end-to-end) and Sprint 6 (return flow).

---

## 7. Audit conclusion

- Strategy Factory is **ready as a foundation** (canonical definition exporter, legacy sync outbox/signing, observe-only rule evaluator, live Lakshmi observations, external-source configuration + reusable provider adapters/vault), but has **no Route A implementation** of the required contracts.
- The codebase already preserves the **no-execution boundary**; the plan must add only controlled canonical push, Route A signal publication to Main Kuber Alpha, source intake/evaluation and return-flow consumption, with flags OFF/PAPER-only by default.
- No finding may be marked closed on this audit or on unit tests alone: S6 push/mapping closure requires PAPER runtime evidence; SF-01 requires real source connectors/owner evidence; SF-02/SF-03/RET-02 require PAPER E2E through Main Kuber Alpha/Middleware.
