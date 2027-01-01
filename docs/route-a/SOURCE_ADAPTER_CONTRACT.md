# Route A Source Adapter Contract

**Date:** 01 Jan 2027
**Scope:** Strategy Factory input-source boundary for Route A. All sources pass through one consistent adapter → validation → owner-bound eligibility → Route A outbox pipeline. PAPER-only default; flags OFF; no fabricated connectors/credentials.

## 1. Common adapter interface

`backend/src/modules/external-source/provider-adapters/provider-adapter.ts`:

- `ExternalProviderAdapter`:
  - `testConnection(ctx)`
  - `listStrategies(ctx) → { strategies, complete }`
  - `listSignals(ctx) → { signals, complete }`
  - `parseSignal(ctx, payload) → ProviderSignalEnvelope` (throws coded `ProviderContractError` on invalid/incomplete input)
- `ProviderAdapter` extends it with `splitWebhookPayloads(ctx, payload) → unknown[]` (handles batch webhook bodies such as Aalap `STRATEGY_ENTRY`).

Every envelope carries non-guessed `externalStrategyId`, trade reference, direction, instrument, optional exchange/segment/tradingDate/quantity/lots/entryPrice and legs with execution fields (`instrumentToken`, `orderType`, `limitPrice`, `triggerPrice`, lots/lotSize/quantity). Missing fields are never invented.

## 2. Consistent validation gates (all sources)

| Gate | Where enforced | Fail behaviour |
|---|---|---|
| **Authenticated source identity** | Webhook: `verifyWebhook` — `HMAC` over `<timestamp>.<rawBody>` (default) or `SHARED_SECRET` (`X-Webhook-Secret`, Aalap), optional timestamp/IP allowlist, timing-safe compare; vault-sealed `webhookSecret`. Poll: provider adapter uses vault credentials/JWT/OAuth2 token cache. | 400/401/403 before any event stored; no secret logged/stored. |
| **Owner-bound source identity** | Source binding `settings.routeA.ownerSubLogin` is mandatory at intake (`assertBindingUsable` rejects a binding without a valid `Kxx-yy` owner with 403 `ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED`, for webhook, poll and replay across **all source types** — Aalap, Stock Options, Spread Watch, Delta Screener, other screeners and manual/test sources). `RouteASignalEligibilityService.classifyExternalSource` additionally verifies the bound owner matches the mapped `ownerSubLogin`; PAPER `ROUTE_A_SOURCE_IDS` allowlist does not override an actual row's owner mismatch. | Source rejected 403 (`ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED`) before event creation, or event `HELD` / producer conflict `ROUTE_A_SOURCE_OWNER_MISMATCH`; no outbox row. |
| **Strategy mapping** | `ExternalMappingService.resolve(sourceId, externalStrategyId)` → active `ExternalMapping` + `StrategyRuleTemplate` with `baseStrategyId`; `RouteASignalEligibilityService` map canonical `STR-…-Kxx-yy` id + owner + current approval + source binding + PAPER allowlist. | Source event `HELD` with `ROUTE_A_SOURCE_MAPPING_*` / `ROUTE_A_SOURCE_BASE_STRATEGY_MISSING` / eligibility code; no outbox row. |
| **Template risk valid** | `validateRiskConfig(template.riskConfig)`. | `HELD` `ROUTE_A_SOURCE_TEMPLATE_RISK_INVALID`. |
| **Instrument token** | Numeric positive Int64 only (`normalizeRouteASignalToken`) — alphanumeric/zero/negative/decimal/out-of-range rejected. | `HELD` `ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` (`signal.token`) or `INVALID_SIGNAL_TOKEN`. |
| **Quantity** | Positive whole integer `<= 2147483647` (whole quantity or whole lots × whole lotSize); fractional/zero/negative/over-int32 values are rejected at intake (never silently rounded/truncated). | `HELD` `ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` (`signal.quantity`) / `INVALID_SIGNAL_QUANTITY`. |
| **Price / trigger** | `LIMIT`/`SL` require `price > 0`; `SL`/`SL-M` require `triggerPrice > 0`; optional fields must be finite non-negative numbers — a present but non-numeric/negative/NaN/Infinity value is rejected for every order type (never silently ignored); never derived from spot/another field. | `HELD` `ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` (`signal.price`/`signal.triggerPrice`) / `SIGNAL_*_REQUIRED`. |
| **Strict signal contract** | `validateRouteASignalRequest` — safe key/external/source/canonical patterns, UUID correlation, enum fields, forbidden secret/Vega/broker keys, 64 KB limit. | `HELD` `ROUTE_A_SIGNAL_INVALID` with reason details; no outbox row. |
| **Idempotency** | `RouteASourceEvent (sourceId,eventKey)` unique + producer `idempotencyKey` unique; retries reuse same signalId/key/payload. | Duplicate result / existing outbox; no duplicate signal/order. |

## 3. Source status matrix

| Source | Adapter | Authentication | Current status | Remaining owner/external input |
|---|---|---|---|---|
| **Aalap Call** | `AalapProviderAdapter` (profile `AALAP`) | Login `x-bypass` + device-bound JWT; `STRATEGY_ENTRY` webhook `X-Webhook-Secret`; TALK-01 closed-call poll | **CONFIG_ONLY** — adapter/webhook split/poll/mapping/held/replay tested with local fakes | Real base URL/credentials in sealed vault, PAPER webhook handshake/secret confirmation, mapped template with `baseStrategyId`, Route A binding; polled EXIT needs leg/execution fields; source owner sign-off |
| **Stock Options** | Declarative `HttpProviderAdapter` (`providerProfile GENERIC`) | Configured API key / JWT / OAuth2 / basic + HMAC or shared-secret webhook | **BLOCKED_OWNER** — generic intake scaffolding only; no owner contract | Owner API contract/endpoints, auth/webhook secret spec, sample payloads, token/execution field mapping, catalog feed, credentials via sealed channel |
| **Spread Watch** | Declarative `HttpProviderAdapter` | same | **BLOCKED_OWNER** | Same as Stock Options |
| **Delta Screener** | Declarative `HttpProviderAdapter` | same | **BLOCKED_OWNER** | Same as Stock Options |
| **Other named screeners** | Declarative `HttpProviderAdapter` | provider-configured | **CONFIG_ONLY** | Named provider endpoints/mapping/auth/credentials |
| **Manual / PAPER test source** | `RouteASignalProducerService.enqueueTestSource` | JWT admin/trader + PAPER flag + allowlist | **TEST_ONLY** — labelled `testOnly:true`, `PAPER_TEST_SOURCE` rule reference; not a real connector; cannot close SF-01 | Pipeline validation only |

### Mandatory owner binding — expected fail-closed impact on legacy/unbound sources

A source binding without `ownerSubLogin` (or with an owner that does not match the strategy mapping's `ownerSubLogin`/canonical `STR-…-Kxx-yy` suffix) is **intentionally rejected/held fail-closed** for every source type and every intake path (webhook, poll, replay). This is expected behaviour, not a compatibility regression: legacy or unbound sources must be explicitly bound before activation. Source owners must supply and operators must configure `settings.routeA = { enabled: true, sourceId, sourceType, ownerSubLogin: 'Kxx-yy', ... }` with `ownerSubLogin` equal to the mapped owner and with execution defaults/credentials in the vault; see `GATED_HANDOFF_PACK_E1_E8.md` §2 (E4) for the required handoff inputs.

### Intake validation evidence

`backend/src/__tests__/route-a-source-intake.spec.ts` (16 tests) covers: binding config validation/defaults/non-secret update, secret sanitization, envelope→signal mapping, missing execution fields, strict token (numeric positive Int64 only; leading zeros normalized; non-numeric/zero/negative rejected), order-type price/trigger rules (LIMIT/SL price > 0, SL/SL-M triggerPrice > 0; invalid supplied price/trigger rejected), whole-number quantity/lots rules, shared-secret/HMAC webhook auth and IP allowlist, Aalap batch split/mapping/held/duplicate/replay, generic HTTP poll, Aalap closed-call poll held honestly for missing exit legs, owner-mismatch hold and mandatory owner-binding rejection.

## 4. Owner/source contract requirements (no fabrication)

To move a source from `BLOCKED_OWNER`/`CONFIG_ONLY` to `CONNECTED_PAPER`:
1. Source owner provides API/webhook contract + sample payloads + auth/signature specification + execution-field mapping + credentials via sealed channel/vault.
2. Operator configures `ExternalSourceConnection` (profile/endpoints/signalMapping/webhook) and Route A binding (`sourceId`, `sourceType`, `ownerSubLogin`, `strategyAllowlist`, `executionDefaults`, optional `pollingEnabled`).
3. Strategy mapping + approved rule template (`baseStrategyId`) must exist; Route A mapping (`externalStrategyId`, owner, sourceId, canonical `STR-…` id) must be explicitly configured.
4. Source event must pass authenticated intake → validation → owner-bound eligibility → outbox; only then is the source **CONNECTED_PAPER** and eligible for PAPER E2E evidence. SF-01 remains OPEN until real connector + PAPER evidence exist; test source does not count.
