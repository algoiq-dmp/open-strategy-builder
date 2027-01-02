# Route A Alignment - Sprint 4 Implementation Report (WP3 Input-Source Ingestion, Adapters & Connector Matrix)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 4 / WP3 - source-level Route A binding, signed provider webhook intake, adapter-backed polling, normalized source-event ledger (held/emitted reasons + replay), Aalap/HTTP adapter wiring to eligibility/producer/outbox, and `SOURCE_CONNECTOR_MATRIX.md`.
**Boundaries:** PAPER-only, all Route A flags default OFF; no activation; no orders; no direct Middleware/Vega/broker calls; no fabricated source connections/endpoints/credentials; no frontend/help UI changes (Sprint 6); Gate 4 NOT SIGNED.

---

## 1. Delivered

### 1.1 Source-level Route A binding (non-secret)
- `external-source/provider-adapters/provider-adapter.ts`: `ProviderSettings.routeA` (`enabled`, `sourceId`, `sourceType`, `ownerSubLogin`, `strategyAllowlist`, `paperTestSource`, `pollingEnabled`, `executionDefaults {exchange, segment, orderType, product, validity}`).
- `external-source/provider-settings.ts`: validates `routeA` fields/enums/owner regex/allowlist/execution defaults.
- `external-source/route-a-binding.ts`: `resolveRouteABinding(source)` deterministic defaults (`sourceId` defaults connection id; Aalap profile defaults `AALAP_CALL`; generic defaults `OTHER`; enabled only when explicitly `routeA.enabled=true`; owner only valid `Kxx-yy`; execution defaults explicit, never invented).
- `external-source/external-source.service.ts` + controller + DTO: `GET /api/external-sources/:id/route-a` (read) and `PUT /api/external-sources/:id/route-a` (admin/trader + audit) merge binding into `settings.routeA`, validate via existing provider-settings, return public binding without credentials/secrets. No secrets returned.
- `ROUTE_A_SOURCE_IDS` config still supported as configured PAPER source allowlist; eligibility now also recognizes active `ExternalSourceConnection` routeA bindings (`enabled=true`, `isEnabled=true`, `status=CONNECTED`, matching `settings.routeA.sourceId` or connection id), with existing legacy rows still working.
- Config: `ROUTE_A_SOURCE_INTAKE_ENABLED` is now an implemented flag; `ROUTE_A_SOURCE_POLL_INTERVAL_MS` (default 60000) added; return callback/reconciliation flags remain fail-closed not implemented.

### 1.2 Normalized source intake service
`backend/src/modules/route-a/route-a-source-intake.service.ts`:
- **Signed provider webhook** `POST /api/external-sources/:id/webhook` (`route-a-source-webhook.controller.ts`, `@Public`, raw body, dedicated `webhook` throttle bucket via `@WebhookRoute`/`@SkipThrottle({default:true})`):
  - requires `ROUTE_A_SOURCE_INTAKE_ENABLED=true` + valid Route A config; source enabled; `settings.routeA.enabled=true`;
  - decrypts sealed webhook secret via `ProviderContextService` + `CredentialVaultService` (never logged/returned);
  - verifies `SHARED_SECRET` (`X-Webhook-Secret` default, default mode for AALAP profile; optional timestamp freshness) or `HMAC` (`x-webhook-signature` over `<timestamp>.<rawBody>` with tolerance) using real `verifySharedSecret`/`verifyWebhookSignature`; optional `settings.webhook.allowedIps` check via `isIpAllowed`; missing/invalid → 401, IP mismatch → 403, invalid JSON → 400.
  - splits provider batch via `ProviderAdapterRouter.splitWebhookPayloads` (Aalap `STRATEGY_ENTRY` grouped by `Unique_S_ID`) and parses each via `parseSignal`.
- **Provider polling**:
  - `POST /api/route-a/sources/:sourceId/poll` and `POST /api/route-a/sources/poll-all` (admin/trader + audit); background poller starts only when `ROUTE_A_SOURCE_INTAKE_ENABLED=true` (non-test, `ROUTE_A_SOURCE_POLLING_DISABLED !== 'true'`, interval `ROUTE_A_SOURCE_POLL_INTERVAL_MS`); polls enabled sources with `routeA.pollingEnabled=true` via existing `ProviderAdapterRouter.listSignals` (Aalap TALK-01 closed calls; generic HTTP declarative endpoint) and `parseSignal`; provider poll errors are caught and returned safely (`ok:false, errorCode, errorMessage`), never crash/emit.
- **Payload sanitization**: recursively drops secret/credential fields (`password`, `secret`, `webhookSecret`, `apiKey`, `accessToken`, `authorization`, `x-bypass`, `cookie`, `credential(s)`, etc.), truncates long strings; stored event payload never includes webhook secrets.
- **Mapping/evaluation/Route A orchestration**:
  - source-level `strategyAllowlist` check (when configured) before mapping;
  - `ExternalMappingService.resolve(sourceId, externalStrategyId)` → mapping + rule template; `NOT_FOUND`/`INACTIVE` held with `ROUTE_A_SOURCE_MAPPING_NOT_FOUND`/`ROUTE_A_SOURCE_MAPPING_INACTIVE`;
  - validates template `riskConfig` via `validateRiskConfig` → held `ROUTE_A_SOURCE_TEMPLATE_RISK_INVALID`;
  - requires `template.baseStrategyId` → held `ROUTE_A_SOURCE_BASE_STRATEGY_MISSING`;
  - builds `RouteASignalPayload` from provider envelope (`direction` ENTRY/EXIT, primary leg `action`/side, instrument token, quantity from leg quantity or lots×lotSize or envelope quantity, symbol, exchange NFO→NSE/BFO→BSE normalization or explicit execution defaults, segment/orderType/product/validity from provider or explicit `executionDefaults`, optional price only when provider supplied limit price, legId); missing fields held `ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` — never invented;
  - calls `RouteASignalProducerService.enqueueFromSource` with binding `sourceId`/`sourceType`, optional owner, stable `idempotencyKey = route-a:<sourceId>:<eventKey>`, label `PAPER_TEST_SOURCE` when binding `paperTestSource=true`; producer eligibility gate still applies (approval + canonical mapping + active source + allowlist). Held/emitted results persisted with reason code/message; no execution path.

### 1.3 Source-event ledger + ops
- Additive Prisma model/migration: `RouteASourceEvent` + `20270103000000_route_a_source_events` (unique `sourceId+eventKey`, provider/sourceType/external IDs/direction/instrument/status/HELD reasons/strategyId/signalId/outboxId/sanitized payload/timestamps/indexes). No FK to allow audit retention; no destructive changes.
- Dedupe: `eventKey` deterministic from provider IDs/part hash + source; duplicate webhook/poll returns existing result (`duplicate:true`) without second outbox; unique `(sourceId,eventKey)` + producer idempotencyKey enforce no duplicate signal.
- Ops controller `route-a-source-ops.controller.ts` (JWT roles + audit):
  - `GET /api/route-a/source-events?limit=&sourceId=&status=` (read-only ledger; no payload/secrets)
  - `POST /api/route-a/sources/:sourceId/poll`
  - `POST /api/route-a/sources/poll-all`
  - `POST /api/route-a/source-events/:id/replay` (replays stored event through adapter/mapping/eligibility; updates event status; held events recover after mapping/template fix; no new eventKey).
- `RouteAModule` imports `ExternalSourceModule`; `ExternalSourceModule` exports `ProviderContextService`; module registers/exports `RouteASourceIntakeService`, webhook + ops controllers.
- `RouteASourceEvent` migration applied additively to local dev DB and validated from zero on scratch DB (all 24 migrations); Prisma client regenerated; API restarted.

### 1.4 Source connector matrix
`docs/route-a/SOURCE_CONNECTOR_MATRIX.md` documented per source (Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners, manual, PAPER test source): owner/status, input contract, SF ingestion path, evaluation→Route A path, evidence, blockers.
- **Aalap Call:** adapter path implemented/tested with fake provider (webhook split/mapping/held/duplicate/replay, poll held/error); **CONFIG_ONLY** pending real Aalap credentials/PAPER webhook handshake/endpoint. Aalap EXIT closed calls have no legs/execution fields today → held honestly (`ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING`).
- **Stock Options / Spread Watch / Delta Screener:** **BLOCKED_OWNER** (no API contract/credentials/connector in repo; exact needed inputs listed). No fabricated connectors.
- **Other screeners/generic HTTP:** **CONFIG_ONLY** via declarative adapter once owner supplies settings.
- **Manual / PAPER test source:** **CONFIG_ONLY / TEST_ONLY**; not counted for SF-01 closure.
- SF-01 remains **OPEN** pending real source connector evidence + PAPER flow.

---

## 2. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| New tests `route-a-source-intake.spec.ts` | **14 passed**: routeA settings validation; binding defaults; binding update via ExternalSourceService (merge/reject invalid/no secret); payload sanitization; envelope→signal + missing fields; Aalap shared-secret webhook split/emit/held/duplicate/event ledger/no provider network/secrets absent; missing/invalid secret & disabled binding & bad JSON; execution/template/base-strategy/inactive blockers; held event replay after mapping fix; generic HMAC signature/timestamp/invalid/expired; IP allowlist; generic HTTP poll → adapter → producer outbox; Aalap closed-call poll via real adapter → held honestly + provider error safe; poll-all only pollingEnabled sources |
| Existing Route A suites | Sprint 1 **19/19**, Sprint 2 **18/18**, Sprint 3 **14/14** still pass (Sprint 1 config test updated: sourceIntake implemented, later flags fail closed) |
| Full backend unit suite | **66 files passed / 11 skipped; 752 passed / 63 skipped** (exit 0; +14 new tests vs Sprint 3 738) |
| Migration | Local dev `kuber_alpha`: `20270103000000_route_a_source_events` applied; scratch DB from zero all 24 migrations applied; Prisma client generated; scratch dropped |
| Live API checks | API restarted, health/ready 200; authenticated `GET /api/route-a/source-events` 200 empty; `POST /route-a/sources/:id/poll`, `/source-events/:id/replay` and public webhook with flag OFF → 503 `ROUTE_A_SOURCE_INTAKE_DISABLED`; unauth ops endpoints 401; `/api/route-a/status` flags all false incl. sourceIntake + sourcePollIntervalMs 60000 |
| Governance/readiness unchanged | `npm run verify:readiness` **14/14 passed** (exit 0); 27 strategies/approvals unchanged; no activation/orders; Gate 4 NOT SIGNED |

---

## 3. Pending / not in Sprint 4 (as planned)

- Sprint 5: signed return-event callback consumer + reconciliation/feedback; Sprint 6: security/ops hardening + read-only UI/help + architecture guard; Sprint 7 internal evidence; Sprint 8 external-gated PAPER E2E.
- Real source credentials/contracts (Aalap live/PAPER, Stock Options, Spread Watch, Delta Screener) remain owner blockers; Aalap EXIT closed-call leg/execution fields need provider contract/explicit exit mapping; no source is `CONNECTED_PAPER` yet.
- Main Kuber Alpha Route A endpoints, PAPER S6 push/PO-9, owner/source mapping confirmation, formal RC1 sign-off remain external blockers; flags remain OFF.
- No frontend UI/help changes in Sprint 4; no finding closure claimed.
