# Route A Operations Runbook, Config Matrix & Rollback

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Sprint 6 (WP5) — security/config/ops hardening, read-only visibility and rollback for the Strategy Factory Route A segment.
**Boundary:** PAPER-only; every Route A flag defaults **OFF**. Strategy Factory publishes approved definitions/signals **only to Main Kuber Alpha S6/Route A paths**, consumes signed return events as **read-only feedback**, and has **no** order, broker, Middleware or Vega execution path. Gate 4 remains **NOT SIGNED**.

---

## 1. Config matrix (all flags default OFF)

| Variable | Default | Gate / behaviour |
|---|---|---|
| `ROUTE_A_ENV` | `DISABLED` | Must be `PAPER` when any flag is enabled |
| `ROUTE_A_PAPER_ONLY` | `true` | Must remain `true` when any flag is enabled |
| `ROUTE_A_CONTRACT_STATUS` | `TBD` | `TBD\|DRAFT\|SIGNED\|PAPER_APPROVED`; never auto-set by code; unsigned status is shown as a blocker |
| `ROUTE_A_CANONICAL_PUSH_ENABLED` | `false` | S6 canonical push producer/worker |
| `ROUTE_A_SIGNAL_FEED_ENABLED` | `false` | Route A signal producer/outbox client/worker |
| `ROUTE_A_SOURCE_INTAKE_ENABLED` | `false` | Signed provider webhook + poll + PAPER test source intake |
| `ROUTE_A_RETURN_CALLBACK_ENABLED` | `false` | Public signed return-event callback (`POST /api/integration/kuber-alpha/route-a/return-events`) |
| `ROUTE_A_RECONCILIATION_ENABLED` | `false` | Status reconciliation worker/endpoints; requires `ROUTE_A_SIGNAL_FEED_ENABLED=true` |
| `ROUTE_A_PAPER_STRATEGY_ALLOWLIST` | empty | Comma-separated strategy/external ids allowed for PAPER signals |
| `ROUTE_A_SOURCE_IDS` | empty | Comma-separated allowed source ids |
| `ROUTE_A_DEFAULT_OWNER_SUB_LOGIN` | empty | Optional PAPER default `^K[0-9]{2}-[0-9]{2}$`; explicit mapping overrides |
| `KUBER_ALPHA_BASE_URL` | existing | Main Kuber Alpha base URL; `https://` required outside loopback (`http://` loopback dev only) |
| `KUBER_ALPHA_SERVICE_ID` | `strategy-factory` | Must be `strategy-factory` |
| `KUBER_ALPHA_SERVICE_SECRET` | existing/env | Outbound HMAC secret; required when any flag is enabled; never returned by status/health/logs |
| `ROUTE_A_RETURN_CALLBACK_SECRET` | empty | Dedicated inbound callback HMAC secret; falls back to `KUBER_ALPHA_SERVICE_SECRET` when unset (health reports shared-secret warning) |
| `ROUTE_A_SIGNAL_PATH` | `/api/v2/route-a/signals` | Frozen Main Kuber Alpha Route A RC1 path; must start with `/api/` |
| `ROUTE_A_STATUS_PATH` | `/api/v2/route-a/signals/{signalId}/status` | Frozen signed status path |
| `ROUTE_A_CALLBACK_PATH` | `/api/integration/kuber-alpha/route-a/return-events` | Frozen inbound callback path |
| `ROUTE_A_TIMEOUT_MS` | `10000` | Outbound HTTP timeout (1000–60000 ms) |
| `ROUTE_A_CALLBACK_TOLERANCE_SECONDS` | `300` | Timestamp replay window (30–3600 s) |
| `ROUTE_A_PUSH_INTERVAL_MS` | `15000` | Canonical push worker interval (when enabled) |
| `ROUTE_A_SIGNAL_INTERVAL_MS` | `10000` | Signal dispatch worker interval |
| `ROUTE_A_RECONCILE_INTERVAL_MS` | `60000` | Reconciliation worker interval |
| `ROUTE_A_SOURCE_POLL_INTERVAL_MS` | `60000` | Source polling worker interval |
| `API_THROTTLE_LIMIT` / `API_THROTTLE_TTL_MS` | `60` / `60000` | Default JWT endpoint bucket |
| `WEBHOOK_THROTTLE_LIMIT` / `WEBHOOK_THROTTLE_TTL_MS` | `600` / `60000` | Dedicated bucket for `@WebhookRoute()` signed callbacks/provider webhooks |
| `ROUTE_A_WORKER_DISABLED` | unset | Set `true` to disable background Route A workers (workers already do not start under `VITEST`) |

**Startup validation** (`backend/src/main.ts` → `validateRouteAConfig`): when any Route A flag is enabled the API **fails startup** if production is detected (`ROUTE_A_PRODUCTION_FORBIDDEN`), `ROUTE_A_ENV` is not `PAPER`, `ROUTE_A_PAPER_ONLY` is false, the base URL is missing/invalid/non-HTTPS outside loopback, service secret is missing, service id is not `strategy-factory`, contract status is invalid, default owner is invalid, a path does not start with `/api/`, or reconciliation is enabled without the signal feed. With all flags OFF the API starts normally and every Route A route is fail-closed or returned as read-only empty data.

**Status/health redaction:** `GET /api/route-a/status` and `GET /api/route-a/health` (JWT admin/trader/analyst) expose only booleans (`hasServiceSecret`, `hasReturnCallbackSecret`), sanitized base URL (embedded `user:pass@` credentials stripped), non-secret paths/intervals, configuration errors and blockers. Secret values are never returned, logged or persisted in sanitized source/return event payloads.

---

## 2. Security controls

| Control | Implementation |
|---|---|
| Outbound service auth | Shared HMAC-SHA256 helper `backend/src/common/service-auth/service-auth.ts`: `METHOD\nPATH\nsha256(rawBody)\ntimestamp\nnonce`, headers `X-Service-Id: strategy-factory`, `X-Service-Timestamp`, `X-Service-Nonce`, `X-Service-Signature`; no JWT fallback for Route A |
| Inbound return callback auth | `POST /api/integration/kuber-alpha/route-a/return-events` (`@Public`, raw body). Requires `X-Service-Id: kuber-alpha`, timestamp within tolerance, signature over exact frozen path + raw bytes; accepts dedicated callback secret or service-secret fallback; timing-safe compare; nonce single-use persisted in `IdempotencyRecord` scope `route-a-return-nonce`; replay → 401 `NONCE_REPLAY` |
| Callback throttle / CSRF | Callback handler marked `@Public`, `@SkipThrottle({default:true})`, `@WebhookRoute()` → dedicated webhook bucket only; global `CsrfGuard` does not block cookie-less signed server callbacks and still blocks cookie-authenticated mutations without an allowed origin |
| Provider webhooks | Existing per-source vault secret (SHARED_SECRET/HMAC), timestamp tolerance, optional IP allowlist, raw body, dedicated webhook throttle bucket |
| Secret handling | Credentials sealed in vault; status/health omit secrets; source/return payloads sanitized (`SECRET_KEY_PATTERN`); no secret values in errors/evidence/tests |
| SSRF / outbound | Existing external-source URL validation; Route A outbound only to configured `KUBER_ALPHA_BASE_URL` S6/Route A paths; HTTPS outside loopback |
| Unknown/mismatch safety | Return event with unknown signal → `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_NOT_FOUND`; strategy/owner/source/request mismatch → `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_MISMATCH:<fields>`; out-of-order → `STALE`; sequence gap → `GAP`; duplicate `eventId` → duplicate ack without reapply |
| Architecture guard | Backend `route-a` module scanned for forbidden `/api/orders`, `/api/strategy/`, `/api/messaging`, Vega/execution env vars, order/Vega/broker imports; only allowed external path prefixes `/api/v2/strategy-factory/`, `/api/v2/route-a/signals`, `/api/integration/kuber-alpha/route-a/return-events`, `/api/route-a/`. Frontend `api/route-a.ts` may call only `/route-a/...` mapping/canonical-push/deployment endpoints; status panel/helpers remain read-only; operator panel has no order/execution/activation controls and no direct `fetch`/external URLs |

---

## 3. Operations procedures

All operator endpoints require JWT; reads allow `admin/trader/analyst`, mutations require `admin/trader` and are audited where marked.

1. **Health & flags:** `GET /api/route-a/health` (config status, flag count, blockers; no secrets) and `GET /api/route-a/status` (canonical mappings/outbox + extended `routeA` sections: signal summary/recent, return events summary/recent, source events summary/recent, reconciliation candidates, blockers). `GET /api/route-a/dashboard` returns the read-only operational lifecycle dashboard (total/draft/validated strategies, deployment pending/deployed/rejected/blocked, callback/reconciliation pending, failed/dead-letter, source-wise status, Kuber connectivity/last sync, and a reason for every rejected/blocked/pending strategy).
2. **UI:** open `/dashboard` for the **Route A operational lifecycle** panel (read-only; no remote probe unless canonical push flag ON in PAPER). Open `/readiness` → **Route A mapping & canonical deployment** operator panel (admin/trader: save explicit mapping; S6 enqueue/process/retry/refresh/reconcile only while flags are ON in PAPER) and **Route A alignment (read-only)** status panel (flags, contract, blockers, mappings, signals, return events, source events, Refresh). Open `/external-sources` for per-source Route A badge/connector matrix label; open a source detail for the read-only **Route A binding & connector matrix** card. No strategy activation/order/position/execution controls exist in any surface; mapping actions are audited and backend RBAC/flag-gated.
3. **Mappings:** `GET /api/route-a/mappings`; `PUT /api/route-a/strategies/:strategyId/mapping` (explicit ownerSubLogin/sourceId; never auto-asserts identity).
4. **Canonical push:** `POST /api/route-a/canonical-push/strategies/:strategyId/enqueue`, `POST /api/route-a/canonical-push/process`, `POST /api/route-a/canonical-push/:outboxId/retry`, `POST /api/route-a/canonical-push/strategies/:strategyId/refresh-status`, `POST /api/route-a/canonical-push/reconcile`, `GET /api/route-a/canonical-push/remote-health`. All fail closed with 503 when the flag is OFF.
5. **Signals:** `GET /api/route-a/signals`, `GET /api/route-a/signals/:id`, `POST /api/route-a/signals/process`, `POST /api/route-a/signals/:id/retry`, `POST /api/route-a/signals/:id/reconcile`, `POST /api/route-a/signals/reconcile`. Retries reuse the same `signalId`/`idempotencyKey`; no direct fallback exists.
6. **Sources:** `GET/PUT /api/external-sources/:id/route-a` (binding), `POST /api/external-sources/:id/webhook` (public signed provider webhook), `POST /api/route-a/sources/:sourceId/poll`, `POST /api/route-a/sources/poll-all`, `GET /api/route-a/source-events`, `POST /api/route-a/source-events/:id/replay`, `POST /api/route-a/test-source/events` (labelled PAPER test only).
7. **Return feedback:** `GET /api/route-a/return-events`, `GET /api/route-a/return-events/:id`, `POST /api/route-a/returns/reconcile`. Dead-letter/stale/gap rows remain visible for investigation; reconciliation queries signed status only.
8. **Triage:**
   - `401 AUTH_FAILED` / `SIGNATURE_INVALID` / `TIMESTAMP_INVALID` / `NONCE_REPLAY` on callback → verify shared secret, clock, and sender nonce uniqueness; nothing was stored.
   - `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_NOT_FOUND` → check `signalId` and Main Kuber Alpha outbox; do not fabricate a signal.
   - `DEAD_LETTER` `ROUTE_A_RETURN_SIGNAL_MISMATCH:*` → compare strategy/owner/source mapping on both sides; fix mapping; never patch stored feedback manually without approval.
   - `STALE` → duplicate/out-of-order delivery already superseded; no action unless sequence generator is reset (requires owner sign-off).
   - `GAP` → run signed status reconciliation for that signal; confirm missing event with Main Kuber Alpha; do not create synthetic events.
   - Signal `UNKNOWN`/`FAILED`/`DEAD_LETTER` or accepted-without-return-feedback → listed as reconciliation candidates in status; run reconcile endpoint in PAPER after enabling the flag.
   - Source event `HELD` with reason → fix mapping/template/risk/execution defaults, then replay the same event.
   - All flags OFF and a Route A POST returns `503 ROUTE_A_*_DISABLED` → expected fail-closed behaviour.
   - Monitoring: `/api/monitoring/metrics/prometheus` exposes `kuber_route_a_flags_enabled`, `kuber_route_a_mappings_total`, `kuber_route_a_canonical_assigned_total`, `kuber_route_a_canonical_push_outbox{status}`, `kuber_route_a_signal_outbox{status}`, `kuber_route_a_return_events{processing_status}`, `kuber_route_a_source_events_held`; alerts `KuberRouteACanonicalPushFailures`, `KuberRouteASignalOutboxFailures`, `KuberRouteAReturnDeadLetters`, `KuberRouteASourceEventsHeld` live in `monitoring/prometheus/alerts.yml`.

---

## 4. Rollback

Route A is additive and gated by flags; **no destructive rollback is required**.

1. **Disable behaviour immediately:** set all `ROUTE_A_*_ENABLED` flags to `false` (or unset them) and restart the API. Workers and fail-closed action endpoints stop; read-only endpoints return empty/flags-OFF state; legacy sync (`StrategySyncOutbox`/`StrategyImportLink`) and all prior features are untouched. `ROUTE_A_ENV=DISABLED` is the default.
2. **Stop background workers only:** set `ROUTE_A_WORKER_DISABLED=true` and restart; manual operator endpoints still fail closed per flag.
3. **Block inbound callback at the edge:** remove/disable any network allowlist/proxy route to `POST /api/integration/kuber-alpha/route-a/return-events`; the endpoint also returns `503 ROUTE_A_RETURN_CALLBACK_DISABLED` when its flag is OFF.
4. **Revert code (if needed):** deploy the previous application build. The Route A migrations are additive and safe to leave in place; if a clean database rollback is formally approved, drop only the Sprint 1–5 Route A tables/columns in reverse migration order after backup:
   - `20270105000001_route_a_signal_last_error_code` — `RouteASignalOutbox.lastErrorCode`, `RouteAStrategyMapping.lastErrorCode` (Sprint 9B schema bugfix; added after rehearsal found missing fields)
   - `20270105000000_route_a_signal_idempotent_replay` — `RouteASignalOutbox.idempotentReplay` (Sprint 9B schema bugfix)
   - `20270104000000_route_a_return_flow` — `RouteAReturnEvent`, `RouteASignalOutbox` feedback columns
   - `20270103000000_route_a_source_events` — `RouteASourceEvent`
   - `20270102000000_route_a_signal_outbox` — `RouteASignalOutbox`
   - `20270101000000_route_a_canonical_push` — `RouteAStrategyMapping`, `RouteACanonicalPushOutbox`
   Current total migrations: **27** (25 original Route A-era + 2 Sprint 9B additive bugfix migrations). Squash/order only with backup and owner approval.
   Do **not** drop legacy tables (`StrategySyncOutbox`, `StrategyImportLink`, etc.); they are never modified by Route A.
5. **Restore prior behaviour:** with flags OFF the system behaves as before this programme: canonical legacy sync, testing and readiness continue; no Route A outbound HTTP, no public callback processing, no background workers. Verify with `GET /api/route-a/status` (`flags` all false), `/api/route-a/health` (`DISABLED`), and `npm run verify:readiness`.

---

## 5. Enablement prerequisites (external, not yet satisfied)

- Main Kuber Alpha Route A RC1 endpoints (`POST /api/v2/route-a/signals`, `GET .../status`) live in PAPER; PAPER S6 `StrategyFactory:PushEnabled=true` + PO-9 service principal.
- Written PAPER sign-off, ownerSubLogin/source mapping confirmation, callback secret + network allowlist, PAPER test strategies/expected Rulebook/Risk outcomes.
- Real input-source owner contracts/credentials/PAPER handshakes (Aalap config-only; Stock Options, Spread Watch, Delta Screener blocked on owner).
- Formal RC1 contract sign-off. Until then all flags stay OFF, SF-01/SF-02/SF-03/RET-02 remain OPEN/PARTIAL and Gate 4 remains NOT SIGNED.
