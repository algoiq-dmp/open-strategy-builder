# Strategy Factory — Production Deployment Readiness Checklist (Route A)

**Date:** 01 Jan 2027
**Status:** Checklist prepared; PAPER/live activation **NOT authorized**; all Route A flags default **OFF**; Gate 4 **NOT SIGNED**.

## 1. Deployment package

- **Backend build:** `cd backend && npm run build` (TypeScript → `backend/dist`); start `node dist/main.js` with environment from approved deployment config (no `.env` committed). Node engine `>=22 <23`.
- **Frontend build:** `cd frontend && npm run build`; deploy build artifacts; API base resolved per environment (`NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_API_PORT` / `NEXT_PUBLIC_API_ENV`; loopback and LAN resolution handled by `api/client.ts`).
- **Database:** `npx prisma migrate deploy` with production `DATABASE_URL` (backup before deploy); regenerate client with `npx prisma generate` as part of build/install.
- **Monitoring artifacts:** `monitoring/prometheus/alerts.yml` (includes `kuber-route-a` alert group); `/api/monitoring/metrics/prometheus` scrape target.
- **Static/marketing:** existing `scripts/deploy.ps1` or approved release pipeline; no SF execution/order worker exists in this package.
- **Evidence/secret hygiene:** no `.env`, `App_Data`, local vault, `backend/.data`, or generated storage artifacts in the package; run secret scan before release.

## 2. Configuration checklist (all flags default OFF)

| Variable | Default | Required production/PAPER value |
|---|---|---|
| `NODE_ENV` | — | `production` (Route A startup refuses flags enabled with production; keep Route A OFF in production unless an approved production policy explicitly changes this control) |
| `ROUTE_A_ENV` | `DISABLED` | `PAPER` only for approved Route A PAPER window; `DISABLED` otherwise |
| `ROUTE_A_PAPER_ONLY` | `true` | Must remain `true` |
| `ROUTE_A_CONTRACT_STATUS` | `TBD` | `PAPER_APPROVED` or `SIGNED` only after written owner/RC1 sign-off |
| `ROUTE_A_CANONICAL_PUSH_ENABLED` | `false` | enable only in approved PAPER window |
| `ROUTE_A_SIGNAL_FEED_ENABLED` | `false` | enable only in approved PAPER window |
| `ROUTE_A_SOURCE_INTAKE_ENABLED` | `false` | enable only in approved PAPER window |
| `ROUTE_A_RETURN_CALLBACK_ENABLED` | `false` | enable only in approved PAPER window |
| `ROUTE_A_RECONCILIATION_ENABLED` | `false` | requires `ROUTE_A_SIGNAL_FEED_ENABLED=true` |
| `ROUTE_A_PAPER_STRATEGY_ALLOWLIST` | empty | comma-separated approved test strategy/external IDs |
| `ROUTE_A_SOURCE_IDS` | empty | comma-separated approved source IDs; does not override source-row owner mismatch |
| `ROUTE_A_DEFAULT_OWNER_SUB_LOGIN` | empty | optional `^K[0-9]{2}-[0-9]{2}$`; explicit mapping overrides |
| `KUBER_ALPHA_BASE_URL` | empty | approved PAPER Main Kuber Alpha base URL (HTTPS outside loopback) |
| `KUBER_ALPHA_SERVICE_ID` | `strategy-factory` | must be `strategy-factory` |
| `KUBER_ALPHA_SERVICE_SECRET` | empty | PO-9 shared service secret matching Kuber Alpha (sealed) |
| `ROUTE_A_RETURN_CALLBACK_SECRET` | empty | dedicated callback HMAC secret (preferred); fallback `KUBER_ALPHA_SERVICE_SECRET` allowed for PAPER with warning |
| `ROUTE_A_SIGNAL_PATH` / `ROUTE_A_STATUS_PATH` | RC1 defaults | must start `/api/`; aligned with Main Kuber Alpha |
| `ROUTE_A_CALLBACK_PATH` | frozen default | must remain `/api/integration/kuber-alpha/route-a/return-events` |
| `ROUTE_A_TIMEOUT_MS` | `10000` | 1000–60000 ms |
| `ROUTE_A_CALLBACK_TOLERANCE_SECONDS` | `300` | 30–3600 s |
| `ROUTE_A_PAPER_SIGNOFF_REF` | empty | written PAPER sign-off reference (required by preflight) |
| `ROUTE_A_WORKER_DISABLED` | unset | `true` to emergency-stop background Route A workers |
| `ROUTE_A_RECONCILE_INTERVAL_MS` / `ROUTE_A_PUSH_INTERVAL_MS` / `ROUTE_A_SIGNAL_INTERVAL_MS` / `ROUTE_A_SOURCE_POLL_INTERVAL_MS` | 60000/15000/10000/60000 | bounded by config parser |
| `DATABASE_URL` | — | production PostgreSQL connection string |
| `CORS_ORIGINS` / `CORS_ALLOW_LAN` | — | exact allowed origins; disable LAN allowance in production |
| Provider credentials (`KUBER_ALPHA_*`, `SURA*`, `GANESH_*`, `TALKOPTIONS_*`, `LLM_API_KEY`, external-source vault) | — | sealed vault/secret manager only; never in repo/docs/logs |

Startup validation (`validateRouteAConfig`) fails fast on production with any Route A flag enabled, non-PAPER env, invalid/HTTP non-loopback URL, missing service secret, invalid service id/contract status/owner/path, or reconciliation without signal feed.

## 3. Secret provisioning requirements

- Use the approved secret manager/vault or sealed local store (ignored `backend/.data`, DPAPI/credential vault); never commit `.env*`, `appsettings.Local.json`, or `local-secrets.dat`.
- Pre-provision and rotate before PAPER:
  - `KUBER_ALPHA_SERVICE_SECRET` — shared PO-9 principal secret; same value configured on Kuber Alpha (`ServiceAuth:Secret`) for S6/Route A.
  - `ROUTE_A_RETURN_CALLBACK_SECRET` — dedicated callback HMAC secret (preferred); if omitted, shared service secret fallback must be explicitly approved (E7).
  - Provider credentials/webhook secrets sealed per external source (`ExternalSourceConnection.credentialCipher`); plaintext only in vault at runtime.
  - `DATABASE_URL` credentials, `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY` (or key ring), LLM/provider API keys managed externally.
- Delivery via sealed channel; secret values must not appear in status/health/dashboard responses, logs, audit payloads, evidence samples, or error messages (`hasServiceSecret` / `hasReturnCallbackSecret` booleans only).
- Rotation: update vault + both systems atomically within callback tolerance window; confirm `401 SIGNATURE_INVALID`/`AUTH_FAILED` does not occur before retiring old secret; replay nonce store prevents reuse only within tolerance.

## 4. Rollback procedure

See `ROUTE_A_RUNBOOK_AND_ROLLBACK.md` §4. Summary:
1. Set all `ROUTE_A_*_ENABLED` flags `false` (or `ROUTE_A_ENV=DISABLED`) and restart API → workers/action endpoints stop fail-closed, read-only returns flags-OFF state; legacy sync/testing/readiness unaffected.
2. Optional worker stop: `ROUTE_A_WORKER_DISABLED=true` + restart.
3. Block inbound callback at network edge; endpoint itself returns 503 with flag OFF.
4. Revert application build to previous release if needed. Route A migrations are additive and safe to leave; only after backup + written approval drop in reverse order:
   - `20270105000001_route_a_signal_last_error_code`
   - `20270105000000_route_a_signal_idempotent_replay`
   - `20270104000000_route_a_return_flow`
   - `20270103000000_route_a_source_events`
   - `20270102000000_route_a_signal_outbox`
   - `20270101000000_route_a_canonical_push`
   Do not drop legacy `StrategySyncOutbox`, `StrategyImportLink` or base tables.
5. Verify `GET /api/route-a/health` = `DISABLED`, `/api/route-a/status` flags all false, `GET /api/route-a/dashboard` flags-OFF state, `npm run verify:readiness`.

## 5. Database compatibility

- PostgreSQL 17 verified locally/scratch from zero: **27 migrations** applied; no new schema migration in this dashboard/immutability/operator-panel pass.
- Route A additive tables: `RouteAStrategyMapping`, `RouteACanonicalPushOutbox`, `RouteASignalOutbox`, `RouteASourceEvent`, `RouteAReturnEvent`; nonce replay reuses `IdempotencyRecord` scope `route-a-return-nonce`.
- Prisma schema/client must be generated in release; `unique` constraints on `externalStrategyId`, `canonicalStrategyId`, `signalId`, `idempotencyKey`, `eventId`, `(sourceId,eventKey)` and `(strategyId,definitionSha256,operation)` provide duplicate push/signal/event protection.
- SF app DB is separate from Main Kuber Alpha DB; integration is HTTP HMAC contracts only (no cross-DB writes). Backup/restore drill and migration rollback documented in `evidence/MIGRATION_AND_ROLLBACK.md`.
- Compatibility with Kuber Alpha 2.0 Route A RC1: paths and contract fields aligned to Kuber `Ka2RouteAController`/`Ka2RouteASignalService`/`Ka2RouteAReturnEventConsumer` code (Kuber `RouteASignalTests` 6/6 reported), canonical Strategy ID `STR-[A-Z0-9]{6}-Kxx-yy`, status mapping includes raw Kuber states, callback envelope v1.0; PAPER endpoint deployment/version interaction still pending E2.

## 6. Monitoring and alerting

- **Operational dashboard:** `/dashboard` → read-only **Route A operational lifecycle** panel; API `GET /api/route-a/dashboard`.
- **Health/status:** `/api/route-a/health`, `/api/route-a/status`, `/api/route-a/canonical-push/remote-health` (signed S6 health; only when canonical push enabled).
- **Prometheus metrics** (`/api/monitoring/metrics/prometheus`):
  - `kuber_route_a_flags_enabled`, `kuber_route_a_mappings_total`, `kuber_route_a_canonical_assigned_total`
  - `kuber_route_a_canonical_push_outbox{status}`
  - `kuber_route_a_signal_outbox{status}`
  - `kuber_route_a_return_events{processing_status}`
  - `kuber_route_a_source_events_held`
  - Existing API/DB/readiness/strategy-testing metrics.
- **Alert rules** (`monitoring/prometheus/alerts.yml` group `kuber-route-a`):
  - `KuberRouteACanonicalPushFailures` — canonical push `FAILED|DEAD_LETTER` > 0 for 5m.
  - `KuberRouteASignalOutboxFailures` — signal `FAILED|DEAD_LETTER|UNKNOWN` > 0 for 5m.
  - `KuberRouteAReturnDeadLetters` — return callback `DEAD_LETTER` > 0 for 5m.
  - `KuberRouteASourceEventsHeld` — source events HELD > 0 for 15m (info).
- Logs: existing audit log + redacted Route A status/errors; secrets never returned.

## 7. Activation gates (separate PAPER vs LIVE)

- **PAPER:** E1–E8 inputs via approved channels, written PAPER sign-off ref/JSON, `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED`/`SIGNED`, `npm run route-a:paper-preflight` exit **0**, approved PAPER allowlist/source IDs/owner mapping, callback secret/allowlist, Kuber PAPER Gateway flags/restart (`StrategyFactory:PushEnabled`, `RouteA:Enabled`, Execution Authority/Policy, `EventDelivery:Enabled`), strict Kuber prerequisites satisfied. Currently preflight exits **1** (5 blockers + 1 warning); no PAPER E2E executed.
- **LIVE/production:** Gate 4 **NOT SIGNED**; separate management/security/broker authorization required; Strategy Factory never activates/orders/executes; live trading not authorized.
