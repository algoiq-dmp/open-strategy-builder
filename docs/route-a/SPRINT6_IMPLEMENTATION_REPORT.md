# Route A Alignment - Sprint 6 Implementation Report (WP5 Security/Ops Hardening + Read-Only UI/Help/Docs)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 6 / WP5 — Route A security/config/ops hardening, startup fail-closed validation, status/health redaction, architecture guard, read-only readiness Route A panel, external-source Route A binding & connector matrix visibility, help/docs updates and rollback runbook.
**Boundaries:** PAPER-only; all Route A flags default OFF; no activation; no orders; no direct Middleware/Vega/broker path; read-only Route A UI only; SF-01/SF-02/SF-03/RET-02 remain OPEN/PARTIAL pending PAPER evidence; Gate 4 NOT SIGNED.

---

## 1. Backend hardening

### 1.1 Config validation, health report and redaction (`backend/src/modules/route-a/route-a.config.ts`)
- Added allowed contract statuses `TBD|DRAFT|SIGNED|PAPER_APPROVED` and validation error `ROUTE_A_CONTRACT_STATUS_INVALID` for unknown values when a flag is enabled.
- Added `sanitizeRouteABaseUrlForDisplay()` — strips embedded `user:pass@` credentials from the Main Kuber Alpha base URL before any status/health response (valid URLs normalised, invalid fallback redacted).
- Added `buildRouteAHealthReport(env)` returning:
  - `status: DISABLED | READY | CONFIG_INVALID`;
  - `flagsEnabledCount`, `configurationErrors`, `blockers` (`ROUTE_A_FLAGS_DISABLED`, `ROUTE_A_CONTRACT_NOT_SIGNED`, shared callback-secret warning, config errors);
  - safe `config` via `toPublicRouteAConfig` (no secret values, sanitized URL).
- Existing hardening retained/verified: production refusal, `ROUTE_A_ENV=PAPER` requirement, `ROUTE_A_PAPER_ONLY=true`, HTTPS required outside loopback, required service secret, service id `strategy-factory`, owner regex, `/api/` path guard, reconciliation requires signal feed.

### 1.2 Startup fail-closed (`backend/src/main.ts`)
- `bootstrap()` calls `validateRouteAConfig(process.env)` before creating the Nest app and throws `Route A configuration invalid: ...` when any flag is enabled with invalid config (flags OFF starts normally; error text contains codes/env names, never values).

### 1.3 New health endpoint (`route-a.controller.ts`)
- `GET /api/route-a/health` (JWT admin/trader/analyst) → `buildRouteAHealthReport(process.env)`; no secrets. Existing `GET /api/route-a/status` also returns top-level `healthStatus` and extended `routeA` sections.

### 1.4 Status read model extension (`route-a-canonical-push.service.ts getStatus`)
Additive read-only `routeA` section on `GET /api/route-a/status`:
- `blockers`, `flagsEnabledCount`;
- `signals`: summary (total/pending/processing/accepted/pendingMain/rejected/failed/deadLetter/unknown; exact via `groupBy` when available) + recent rows (no request payload);
- `returns`: summary (total/applied/duplicate/stale/gap/deadLetter) + recent events (no sanitized payload);
- `sourceEvents`: summary (total/emitted/held/received) + recent events (no payload);
- `reconciliation`: enabled flag, candidates count (UNKNOWN/FAILED/DEAD_LETTER or accepted/pending without return feedback), hint.
All queries use optional chaining so existing mock-based tests and minimal databases remain compatible. Status output never contains service/callback secrets.

### 1.5 Security tests (`backend/src/__tests__/route-a-security-guard.spec.ts`, 11 tests)
- Health/config redaction: flags OFF DISABLED; valid PAPER READY with unsigned contract blocker and shared-secret warning; credential stripping; sanitized base URL; full invalid-config matrix (production, missing PAPER, paperOnly false, HTTP non-loopback, missing/invalid URL, missing secret, service id, contract status, owner, reconciliation dependency, path); main.ts startup guard source check.
- Callback controls: `@Public`, `@WebhookRoute`, default throttle skip metadata, webhook bucket `skipIf` behaviour, `isWebhookThrottledRoute`; `CsrfGuard` allows cookie-less signed callback, blocks cookie mutations without origin and blocks evil origin.
- `getStatus` extended summaries + no secret leak.
- Architecture guard — backend `route-a` module scanned:
  - every `/api/...` literal must match allowlist `/api/v2/strategy-factory/`, `/api/v2/route-a/signals`, `/api/integration/kuber-alpha/route-a/return-events`, `/api/route-a/`;
  - imports must not reference execution/vega/broker modules;
  - forbidden tokens absent (`/api/orders`, `/api/strategy/`, `/api/messaging`, `orders/place|create`, `strategy/action`, `EXECUTION_TRANSPORT`, `VEGA_*` credentials, `TalkStrategy`, `MasterOrderProcessor`, `TalkStrategyVegaProcessorClient`, `IOrderProcessor`).
- Architecture guard — frontend Route A files:
  - `frontend/src/api/route-a.ts` imports only `apiGet`;
  - API/lib/panel contain no `apiPost/apiPut/apiPatch/apiDelete`, no order/execution/strategy API paths, no `placeOrder`/`squareOff`/`startStrategy`/`terminateStrategy`/`activateStrategy`, no execution/Vega env tokens.
- New migration: none (Sprint 6 hardens config/ops/UI on existing Sprint 1–5 additive tables; local DB remains at 25 migrations).

---

## 2. Frontend read-only visibility

### 2.1 Route A read-only client/helpers
- `frontend/src/api/route-a.ts` — typed GET-only client for `/route-a/status` and `/route-a/health` (no mutations).
- `frontend/src/lib/route-a.ts` — pure helpers: flag entries/descriptions, contract/health labels/tones, signal/return/source event tones, `summarizeRouteAStatus`, `routeABindingLabel`, `connectorMatrixMeta` (Aalap CONFIG_ONLY; Stock Options/Spread Watch/Delta Screener BLOCKED_OWNER; generic declarative CONFIG_ONLY) and static external blocker list.

### 2.2 Readiness panel (`frontend/src/components/route-a/route-a-status-panel.tsx`)
- Mounted at the bottom of `/readiness` (`<RouteAStatusPanel />`), always rendered even if readiness strategy queries fail.
- Shows: health badge (Disabled/-Enabled PAPER/Configuration invalid), 5 feature flag badges (all OFF default; descriptions on hover), environment/contract/PAPER-only/target service/secret-configured booleans, configuration errors, backend blockers + external gates, KPI strip (canonical mappings, signal outbox, return events, source events + reconciliation state/candidates), canonical mappings table, recent return events (processing status + rejection reason), recent signal outbox rows (status + return feedback), recent source intake events.
- Single action: **Refresh** (GET refetch). Honest loading/error state with Retry. No activation/deploy/order/trade controls.

### 2.3 External sources Route A visibility
- `frontend/src/api/external-sources.ts`: added `ProviderSettings.routeA` type, `SourceRouteABindingResponse` and GET `getSourceRouteABinding(id)`.
- `/external-sources` list: new **Route A** column showing binding label badge (not configured / binding off / paper test source / bound) and connector matrix label.
- `/external-sources/[id]` detail: new read-only **Route A binding & connector matrix** card above tabs showing binding badge, connector matrix label + blocker, sourceId/type/owner/allowlist/polling/paper test flag/execution defaults chips, explicit unavailable error if the binding request fails, and OFF-by-default/no-activation note. No write control added.

### 2.4 Frontend tests (`frontend/src/__tests__/route-a.test.tsx`, 6 tests)
- Pure helper coverage (flags, contract/health labels/tones, summary counts/blockers, binding labels, connector matrix statuses).
- Component render: flags/mappings/signals/return events/source events/blockers visible; exactly one button (`Refresh Route A status`); no activate/deploy/order/buy/sell/square button.
- Honest unavailable state with Retry on API failure.
- Wiring guard: readiness page mounts `RouteAStatusPanel`; external-sources list uses `routeABindingLabel`/`connectorMatrixMeta`; detail page uses `getSourceRouteABinding` and `source-route-a-binding`.

### 2.5 Help & docs
- Help content updated:
  - `kuber-alpha-readiness` (page article + details): Route A alignment panel section/playbook, keywords/related topics;
  - `external-sources` (base article + details): Route A binding badge & connector matrix; source blockers;
  - `external-sources-detail` (base article + details): read-only Route A binding card.
- Help PDF regenerated (`docs/Strategy-Factory-Detailed-Help-Guide-2027.pdf`, `docs/Strategy-Factory-Detailed-Help-Guide.pdf`, `frontend/public/help/Strategy-Factory-Detailed-Help-Guide.pdf`).
- New runbook: `docs/route-a/ROUTE_A_RUNBOOK_AND_ROLLBACK.md` (config matrix, security controls, ops procedures, triage, rollback — flags OFF restores prior behaviour; additive migrations).
- Connector matrix doc updated with UI visibility note.

---

## 3. Verification

| Check | Result |
|---|---|
| Backend `tsc --noEmit` / `npm run build` | exit 0 |
| New backend security/guard tests `route-a-security-guard.spec.ts` | **11/11 passed** |
| Existing Route A suites | Sprint 1 19 / Sprint 2 18 / Sprint 3 14 / Sprint 4 14 / Sprint 5 11 — pass |
| Full backend suite | **68 files passed / 11 skipped; 774 passed / 63 skipped** (exit 0; +11 new tests vs Sprint 5 763) |
| Frontend `tsc --noEmit` | exit 0 |
| New frontend tests `route-a.test.tsx` | **6/6 passed** |
| Help coverage test | **16/16 passed** |
| Full frontend suite | **53 files passed; 482 passed** (exit 0; +6 new tests vs 476 baseline) |
| Help PDF regenerated | `npm run build:help-pdf` exit 0 — 52 articles, 11 categories, 305 sections, 56 pages; `docs/Strategy-Factory-Detailed-Help-Guide-2027.pdf` / `.html`, `docs/Strategy-Factory-Detailed-Help-Guide.pdf` and `frontend/public/help/Strategy-Factory-Detailed-Help-Guide.pdf` updated |
| Backend API restart + live checks | API restarted and healthy (200). Auth `GET /api/route-a/health` 200 `{status:"DISABLED", flagsEnabledCount:0, configurationErrors:[], blockers:["ROUTE_A_FLAGS_DISABLED..."]}` flags all false, `hasReturnCallbackSecret:false`; `GET /api/route-a/status` 200 `healthStatus:"DISABLED"`, flags all false, mappings 0, canonical summary all 0, routeA signal/return/source summaries all 0, reconciliation disabled/candidates 0, blockers flags-disabled; response contains no service/callback secret values; public callback flags OFF → 503 `ROUTE_A_RETURN_CALLBACK_DISABLED`; `POST /api/route-a/returns/reconcile` → 503 `ROUTE_A_RECONCILIATION_DISABLED`; unauth `/route-a/health`, `/status`, `/return-events` → 401 |
| Frontend deploy + live Playwright check | `scripts/deploy.ps1 -SkipBackend` exit 0 (build 59 output lines, web PID 14812 online, ready, smoke routes 200/307). Playwright login → `/readiness`: `[data-testid="route-a-status-panel"]` visible (text length 1936), flags OFF, `ROUTE_A_FLAGS_DISABLED` blocker and read-only note rendered, panel has exactly **1** button (`Refresh Route A status`); `/external-sources` renders `Route A` column. |
| Readiness/governance | `npm run verify:readiness` **14/14 passed**; 27 strategies unchanged; no activation/orders; Gate 4 NOT SIGNED |

External blockers unchanged (Main Kuber Alpha Route A RC1/PAPER, PAPER S6/PO-9, real source contracts/credentials, RC1 sign-off). No finding closure claimed; SF-01 remains OPEN.
