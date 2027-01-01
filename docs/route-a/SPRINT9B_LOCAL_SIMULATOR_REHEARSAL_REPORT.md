# Route A Sprint 9B — Local Two-Service PAPER-like Simulator Rehearsal (Internal Simulation Only)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Status:** **INTERNAL REHEARSAL DELIVERED** — local mock Main server + real Strategy Factory HTTP app on an isolated scratch database. **Not PAPER E2E evidence; does not close any finding; flags remain OFF in the live runtime; Gate 4 NOT SIGNED.**

---

## 1. What was built

| Component | File / command | Purpose |
|---|---|---|
| Rehearsal runner | `backend/scripts/route-a-local-rehearsal.cjs` → `npm run route-a:local-rehearsal` | Creates disposable scratch PostgreSQL DB `kuber_alpha_route_a_rehearsal`, applies all migrations from zero, runs only the 9B rehearsal spec, drops the DB in `finally`. Never touches the running app DB or external/PAPER services. |
| Two-service rehearsal spec | `backend/src/__tests__/route-a-local-simulator.integration.spec.ts` | Boots the real Strategy Factory Nest app (from `AppModule`, real HTTP + JWT) against a local mock Main Kuber Alpha HTTP server that verifies service-auth signatures for S6/Route A calls, implements S6 push/status + Route A signal/status contracts, and sends signed return callbacks to SF. Gated by `TEST_DATABASE_URL` (skipped in normal unit runs). |
| Schema bugfix migrations | `20270105000000_route_a_signal_idempotent_replay`, `20270105000001_route_a_signal_last_error_code` | Additive migrations for Prisma fields the dispatch/return services were already writing (see §3). |

Rehearsal environment is isolated: all five Route A flags enabled **only in the test process** with `ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED`, loopback mock Main URL, dedicated test callback secret, `ROUTE_A_WORKER_DISABLED=true`, isolated `INTEGRATION_SETTINGS_PATH` temp file (so saved local integration settings cannot override the mock base URL), and an ephemeral SF port. No live/PM2 configuration was changed.

---

## 2. Rehearsed scenarios (all over real SF HTTP against local mock Main)

Positive path:
1. JWT login (seeded scratch admin user), explicit mapping via `PUT /api/route-a/strategies/:id/mapping`.
2. Canonical push enqueue + process → mock S6 verifies HMAC service auth and returns `ack: ACCEPTED` → mapping stores `canonicalStrategyId=STR-000001-K01-01`, `configVersion=1`, `kuberStrategyStatus=REGISTERED_INACTIVE`; signed status refresh succeeds.
3. PAPER-labelled test source signal (`POST /api/route-a/test-source/events`, `testOnly:true`) → outbox `PENDING`.
4. `POST /api/route-a/signals/process` → mock Main verifies HMAC + `Idempotency-Key`, returns 202 ACCEPTED with `routeARequestId=ra-sim-*`; SF outbox `ACCEPTED`.
5. Mock Main sends signed return callbacks (`POST /api/integration/kuber-alpha/route-a/return-events`): `SIGNAL_ACCEPTED`, `ORDER_ACKNOWLEDGED`, `ORDER_FILLED`, `TRADE`, `POSITION` → SF applies read-only feedback (`latestReturnStatus=OPEN`, `filledQuantity=65`, `averagePrice=125.5`, `lastReturnSequence=3`, position feedback).
6. Callback failure drills: nonce replay → 401 `NONCE_REPLAY`; duplicate `eventId` → 200 duplicate ack no reapply; stale sequence → `STALE`; gap → `GAP`; bad signature → 401; unknown signal → `DEAD_LETTER`.
7. Signed status reconciliation → clean (`mismatches=0`, checked ≥1).
8. Unknown `503` drill: mock returns 503 after accepting; SF marks `UNKNOWN`; signed status reconcile resolves to `ACCEPTED` with no second POST (same row/keys).
9. Rulebook/Risk reject drill: mock returns 422 `RULEBOOK_RISK_REJECTED`; SF marks `REJECTED` with reason, attempts=1, no retry.
10. Duplicate source event delivery with same idempotency key/signalId returns the same outbox row (count 1).
11. Ineligible drills: invalid owner (`ROUTE_A_OWNER_MISMATCH`), unapproved strategy (`ROUTE_A_APPROVAL_REQUIRED`), approved-but-unmapped strategy (`ROUTE_A_MAPPING_REQUIRED`) → 409, no outbox row.
12. No direct fallback: every request recorded by mock Main is only `/api/v2/strategy-factory/*` or `/api/v2/route-a/signals*`; all passed HMAC auth verification (server would 401 otherwise). Status response contains no service/callback secret.

---

## 3. Real defects found by the rehearsal and fixed

The rehearsal used a real Prisma/PostgreSQL schema instead of the per-sprint fake DB mocks and exposed three Prisma update fields written by Route A services that did not exist in the schema:

| Missing Prisma field | Where written | Effect on real DB | Fix |
|---|---|---|---|
| `RouteASignalOutbox.idempotentReplay` | `route-a-signal-dispatch.service.ts` on accepted/pending ACK | `PrismaClientValidationError: Unknown argument idempotentReplay` → HTTP 500 on signal processing | Additive migration `20270105000000_route_a_signal_idempotent_replay` (`BOOLEAN NOT NULL DEFAULT false`) + schema field |
| `RouteASignalOutbox.lastErrorCode` | signal dispatch/update and return service feedback updates | Unknown argument `lastErrorCode` on dispatch/reconcile/return apply | Additive migration `20270105000001_route_a_signal_last_error_code` (`TEXT NULL`) + schema field |
| `RouteAStrategyMapping.lastErrorCode` | canonical push ACK_PENDING mapping update | Unknown argument `lastErrorCode` on that branch | Same migration `20270105000001...` (`TEXT NULL`) + schema field |

Applied to local dev `kuber_alpha` (now **27** completed migrations) and validated from zero in the rehearsal/scratch integration run. Local API stopped briefly only for Prisma generate/migrate and restarted healthy; existing live Route A data unchanged (tables 0 rows; flags OFF).

---

## 4. Verification

| Check | Result |
|---|---|
| `npm run route-a:local-rehearsal` | **PASS** — 1/1 rehearsal test; scratch DB created/migrated (27 migrations)/dropped; exit 0 |
| Full scratch integration (`npm run test:integration:scratch`) | **13 files / 66 tests passed** (includes rehearsal + Route A persistence; 27 migrations from zero; scratch DB dropped) |
| Backend full unit/contract suite | **71 files passed / 13 skipped (84); 786 passed / 66 skipped (852)** |
| Backend `tsc --noEmit` / `npm run build` | exit 0 |
| Live runtime after deploy | API/web healthy (PID 31588 / 50908); smoke 8/8; `/api/route-a/health` 200 `DISABLED` flags all false; Route A table rows `0/0/0/0/0`; 27 strategies READY / 0 ACTIVE |
| Findings | unchanged (SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL) |
| Gate 4 | **NOT SIGNED** |

---

## 5. Limits (honest)

- The mock Main server is a local contract simulation, **not** Main Kuber Alpha, Middleware Rulebook/Risk, Vega PAPER or a real input source. No PAPER evidence was produced and no finding may be closed from this rehearsal.
- The rehearsal used the PAPER-labelled test source path; it did not exercise real provider credentials or source connectors.
- The mock Main server validates service-auth signatures and basic envelopes but is not a full reimplementation of Kuber Alpha's validator/DB/auth.
- Route A flags remain OFF in the live runtime; Sprint 8 remains BLOCKED on external inputs E1–E8 + written PAPER sign-off.
