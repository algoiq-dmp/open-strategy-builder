# Route A — Migrations & Rollback Evidence

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Additive Prisma migrations introduced by Route A Sprints 1, 2, 4 and 5, plus 2 additive Sprint 9B bugfix migrations. **Sprint 7 snapshot: 25 migrations** (all applied on local dev and from zero on temporary scratch PostgreSQL 17 during Sprint 7). **Current total after Sprint 9B (01 Jan 2027): 27 migrations** — see §5 below.

---

## 1. Route A migrations

| # | Migration | Models / changes | Destructive? | Introduced |
|---|---|---|---|---|
| 1 | `20270101000000_route_a_canonical_push` | New tables `RouteAStrategyMapping`, `RouteACanonicalPushOutbox` (canonical S6 push mapping, outbox, ack/status fields, unique logical key, attempt/backoff, IDs/indexes) | No (additive) | Sprint 1 |
| 2 | `20270102000000_route_a_signal_outbox` | New table `RouteASignalOutbox` (unique `signalId`/`idempotencyKey`, strict request payload/hash/bytes, status, routeARequestId, mainStatus, retry/dead-letter fields, latest status + feedback fields, FK to `Strategy`, indexes) | No (additive) | Sprint 2 |
| 3 | `20270103000000_route_a_source_events` | New table `RouteASourceEvent` (unique `(sourceId,eventKey)`, provider/source/type, direction/instrument, status/reason, linked strategy/signal/outbox, sanitized payload, received/processed timestamps, indexes) | No (additive) | Sprint 4 |
| 4 | `20270104000000_route_a_return_flow` | New table `RouteAReturnEvent` (unique `eventId`, eventType/sequence/occurred/received, correlation/signal/request/strategy/owner/source/client/trade identifiers, status/fill/avg/reason/position, sanitizedPayload, processingStatus, rejectionReason, indexes) + additive feedback columns on `RouteASignalOutbox` (`lastReturnSequence` default 0, `latestReturnStatus`, `latestReturnAt`, `returnFeedback` JSONB) | No (additive) | Sprint 5 |

No legacy table (`StrategySyncOutbox`, `StrategyImportLink`, `Strategy`, etc.) was altered or dropped by Route A migrations. Replay nonces reuse existing `IdempotencyRecord` with scope `route-a-return-nonce`.

## 2. From-zero scratch validation (Sprint 7)

Temporary database `route_a_scratch_s7` created on local PostgreSQL 17 (`127.0.0.1:8032`), migrated with:

```powershell
$env:DATABASE_URL="postgresql://vyuh@127.0.0.1:8032/route_a_scratch_s7?schema=public"
npx prisma migrate deploy
```

Observed:
- `25 migrations found`; all applied successfully (exit 0).
- `_prisma_migrations` completed rows: **25**.
- Route A tables present: `RouteACanonicalPushOutbox`, `RouteAReturnEvent`, `RouteASignalOutbox`, `RouteASourceEvent`, `RouteAStrategyMapping`.
- `RouteASignalOutbox` feedback columns present: `lastReturnSequence`, `latestReturnAt`, `latestReturnStatus`, `returnFeedback`.
- `RouteAReturnEvent` / `RouteASourceEvent` / `RouteA*` unique constraints and indexes created.
- Persistence integration spec `route-a-persistence.integration.spec.ts` **2/2 passed** against this scratch DB (see `COMMANDS_AND_RESULTS.md` §2).
- Scratch DB dropped after validation.

Local dev DB `kuber_alpha`: 25 completed migrations, Route A tables exist and all Route A tables have **0 rows** (flags OFF, no PAPER run). No migration applied to production or any external database.

## 3. Rollback drill (scratch)

Applied `docs/route-a/ROUTE_A_RUNBOOK_AND_ROLLBACK.md` §4 rollback SQL in a transaction on `route_a_scratch_s7`:

1. `DROP TABLE IF EXISTS "RouteAReturnEvent";`
2. `ALTER TABLE "RouteASignalOutbox" DROP COLUMN IF EXISTS lastReturnSequence, latestReturnStatus, latestReturnAt, returnFeedback;`
3. `DROP TABLE IF EXISTS "RouteASourceEvent";`
4. `DROP TABLE IF EXISTS "RouteASignalOutbox";`
5. `DROP TABLE IF EXISTS "RouteACanonicalPushOutbox";`
6. `DROP TABLE IF EXISTS "RouteAStrategyMapping";`

Observed:
- `remaining_routea_tables | 0`
- `legacy_tables_present | t|t|t` → `Strategy`, `IdempotencyRecord`, `StrategySyncOutbox` still present.
- `migrations_still_recorded | 25` (history rows left intact; code revert + flags OFF is the recommended rollback; table rollback is manual and only with backup/approval).
- `ROLLBACK_DRILL_EXIT=0`; scratch DB dropped afterwards.

## 4. Rollback guidance

- **Primary rollback:** set all `ROUTE_A_*_ENABLED` flags false / `ROUTE_A_ENV=DISABLED` and restart API. Workers stop, endpoints return 503/empty, legacy sync and all prior functionality are unchanged. Flags are OFF by default.
- **Worker stop only:** `ROUTE_A_WORKER_DISABLED=true` + restart.
- **Inbound callback block:** remove edge allowlist route; endpoint also returns `503 ROUTE_A_RETURN_CALLBACK_DISABLED` when flag OFF.
- **Code revert:** deploy prior build; additive tables can remain unused. Only drop Route A tables/columns manually in reverse order after backup and approval (drill verified above on scratch). Never drop legacy sync tables.

## 5. Sprint 9B bugfix migrations (01 Jan 2027 — current total 27)

The Sprint 9B local two-service rehearsal ran Route A services against a real Prisma/PostgreSQL scratch schema and found three fields written by services but absent from the Prisma schema (previous fake-DB unit mocks accepted arbitrary fields, so this was hidden). Fixed with additive migrations:

| Migration | Change |
|---|---|
| `20270105000000_route_a_signal_idempotent_replay` | `ALTER TABLE "RouteASignalOutbox" ADD COLUMN IF NOT EXISTS "idempotentReplay" BOOLEAN NOT NULL DEFAULT false` |
| `20270105000001_route_a_signal_last_error_code` | `ALTER TABLE "RouteASignalOutbox" ADD COLUMN IF NOT EXISTS "lastErrorCode" TEXT`; `ALTER TABLE "RouteAStrategyMapping" ADD COLUMN IF NOT EXISTS "lastErrorCode" TEXT` |

Verification:
- Local dev `kuber_alpha`: migrations applied; completed migrations **27**; Route A tables 0 rows; API restarted healthy.
- Scratch from zero (`npm run test:integration:scratch`): **13 integration files / 66 tests passed** with all 27 migrations; scratch DB dropped.
- `npm run route-a:local-rehearsal`: passed with 27 migrations applied from zero; scratch DB dropped.
- Rollback: the earlier rollback SQL drops `RouteASignalOutbox`/`RouteAStrategyMapping` entirely (covering these columns); for a minimal column-only rollback on an earlier schema: `ALTER TABLE "RouteASignalOutbox" DROP COLUMN IF EXISTS "idempotentReplay", DROP COLUMN IF EXISTS "lastErrorCode"; ALTER TABLE "RouteAStrategyMapping" DROP COLUMN IF EXISTS "lastErrorCode";` after backup/approval.
