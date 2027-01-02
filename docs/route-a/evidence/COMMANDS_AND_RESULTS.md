# Route A Sprint 7 — Commands & Results Evidence

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Note:** All commands ran locally; no production/live calls or external provider calls were made. Test DB runs used temporary scratch databases created and dropped locally on PostgreSQL 17 (`127.0.0.1:8032`).

---

## 1. Backend

```powershell
cd backend
node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
# exit 0

npm run build
# > strategy-factory-api@1.0.0 build
# > tsc
# exit 0

npx vitest run --maxWorkers=2
# Test Files  69 passed | 12 skipped (81)
# Tests       777 passed | 65 skipped (842)
# exit 0
```

### Route A targeted suites

```powershell
cd backend
npx vitest run src/__tests__/route-a-security-guard.spec.ts src/__tests__/route-a-return-flow.spec.ts `
  src/__tests__/route-a-canonical-push.spec.ts src/__tests__/route-a-signal-producer.spec.ts `
  src/__tests__/route-a-signal-dispatch.spec.ts src/__tests__/route-a-source-intake.spec.ts `
  src/__tests__/route-a-contract-matrix.spec.ts --maxWorkers=1
# 7 files passed; 91 tests passed (post Kuber-response alignment; 90 before added return-event subset test)
```

| Suite | Tests | What it covers |
|---|---|---|
| `route-a-canonical-push.spec.ts` | 19 | Config default OFF, HMAC signer vectors + legacy helper compatibility, approval mapping/current-hash gate, strict S6 payload/root keys/hashes, owner validation + mapping immutability, enqueue idempotency, POST/PUT signed dispatch, ACK ACCEPTED/PENDING/REJECTED, permanent/retryable errors, signed status refresh, health/status secret redaction, mock S6 server contract |
| `route-a-signal-producer.spec.ts` | 18 | Signal contract strict fields/forbidden fields/64 KB limit, owner/token normalisation, approval/canonical mapping/source/allowlist eligibility blockers, producer persistence/idempotency, observe-only evaluation derivation + HOLD/INSUFFICIENT_DATA block, PAPER test source labelled/allowlist, list/get/counts |
| `route-a-signal-dispatch.spec.ts` | 14 | HTTP classification/backoff, ACK/status parsing, flag gate, signed POST + stable Idempotency-Key, 202 ACCEPTED/PENDING, 200 replay, 4xx permanent REJECTED, 429/500 retry + dead-letter, 503 unknown status query -> ACCEPTED without second POST, 404 status requeue same signal/key, manual retry, timeout, reconcile update, mismatch flag, reconcile summary |
| `route-a-source-intake.spec.ts` | 14 | Route A source binding settings validation/resolution/update, secret payload sanitization, provider envelope signal build + missing execution fields (incl. non-numeric/zero token held, leading-zero token normalised), shared-secret Aalap webhook split/emit/hold, invalid secret/unbound rejection without events, held template/risk/base-strategy blockers, eligibility hold + replay after fix, HMAC timestamp/signature rejection, IP allowlist, generic HTTP polling, Aalap closed-call polling held EXIT, poll-all filter |
| `route-a-return-flow.spec.ts` | 12 | Return contract all 10 event types + invalid matrix, callback flag OFF, auth failures (headers/service id/signature/tampered body/expired/malformed), dedicated callback secret + nonce replay, SIGNAL_ACCEPTED apply + sanitized payload + feedback + eventId duplicate, STALE/GAP, unknown/mismatch dead-letter, ORDER_* / TRADE / POSITION read-only feedback + SIGNAL_REJECTED, current Kuber ORDER_* subset keeps synchronously accepted outbox ACCEPTED without SIGNAL_ACCEPTED/TRADE/POSITION, invalid JSON/contract/header mismatch, list/get + reconcile gating |
| `route-a-security-guard.spec.ts` | 11 | Health/config redaction + invalid-config matrix + startup guard, sanitized base URL, shared-secret warning, callback @Public/@WebhookRoute/throttle skip + webhook bucket, CSRF exemption, backend architecture guard (allowed paths/imports/tokens), frontend GET-only guard, extended status summaries without secret leak |
| `route-a-contract-matrix.spec.ts` | 3 | Raw-body exactness (pretty-printed signed raw accepted; compacted re-serialisation rejected), all 10 RC1 event types applied in order as read-only feedback with dedupe, SIGNAL_REJECTED read-only + per-`clientOrderId` order sequence scoping + stale rejection |

## 2. Scratch PostgreSQL migration, persistence integration & rollback drill

Temporary DB: `route_a_scratch_s7` on local PostgreSQL 17 (`127.0.0.1:8032`, role `vyuh`), created and dropped for the run; never the application DB.

```powershell
# create scratch DB
psql -h 127.0.0.1 -p 8032 -U vyuh -d postgres -c "CREATE DATABASE route_a_scratch_s7"
# apply all migrations to the empty scratch DB
$env:DATABASE_URL="postgresql://vyuh@127.0.0.1:8032/route_a_scratch_s7?schema=public"
npx prisma migrate deploy
# -> 25 migrations found / All migrations have been successfully applied / exit 0
```

Verified on scratch DB (SQL):

```text
migrations           | 25
routea_tables        | RouteACanonicalPushOutbox,RouteAReturnEvent,RouteASignalOutbox,RouteASourceEvent,RouteAStrategyMapping
feedback_cols        | lastReturnSequence,latestReturnAt,latestReturnStatus,returnFeedback
```

### Persistence integration spec (real Prisma/PostgreSQL on scratch)

```powershell
$env:TEST_DATABASE_URL="postgresql://vyuh@127.0.0.1:8032/route_a_scratch_s7?schema=public"
npx vitest run src/__tests__/route-a-persistence.integration.spec.ts --maxWorkers=1
# ✓ src/__tests__/route-a-persistence.integration.spec.ts (2 tests) 756ms
# Test Files  1 passed (1)
# Tests       2 passed (2)
# exit 0
```

Proves against real PostgreSQL:
- signed unknown-signal return event persisted as `DEAD_LETTER` (`ROUTE_A_RETURN_SIGNAL_NOT_FOUND`) with sanitized payload (secret keys removed, non-secret key retained);
- nonce replay rejected through unique `IdempotencyRecord` scope `route-a-return-nonce`;
- duplicate `eventId` with fresh nonce returns duplicate ack and does not create a second row;
- `RouteASourceEvent` `(sourceId,eventKey)` unique conflict raises `P2002`;
- `RouteAReturnEvent` `groupBy(processingStatus)` grouping works (`APPLIED/GAP/STALE`).

### Rollback drill on scratch

Applied the runbook rollback SQL in a transaction:

```sql
BEGIN;
DROP TABLE IF EXISTS "RouteAReturnEvent";
ALTER TABLE "RouteASignalOutbox"
  DROP COLUMN IF EXISTS "lastReturnSequence",
  DROP COLUMN IF EXISTS "latestReturnStatus",
  DROP COLUMN IF EXISTS "latestReturnAt",
  DROP COLUMN IF EXISTS "returnFeedback";
DROP TABLE IF EXISTS "RouteASourceEvent";
DROP TABLE IF EXISTS "RouteASignalOutbox";
DROP TABLE IF EXISTS "RouteACanonicalPushOutbox";
DROP TABLE IF EXISTS "RouteAStrategyMapping";
COMMIT;
```

Result:

```text
remaining_routea_tables | 0
legacy_tables_present   | t|t|t  (Strategy, IdempotencyRecord, StrategySyncOutbox)
migrations_still_recorded | 25
ROLLBACK_DRILL_EXIT=0
```

Scratch DB dropped afterwards (`DROP DATABASE` exit 0). Local dev `kuber_alpha` was **not** rolled back and remains at 25 completed migrations.

## 3. Frontend

```powershell
cd frontend
node node_modules/typescript/bin/tsc --noEmit --pretty false
# exit 0

npx vitest run --maxWorkers=2 --testTimeout=120000
# Test Files  53 passed (53)
# Tests       482 passed (482)
# exit 0
```

Targeted:

- `route-a.test.tsx` **6/6** (pure helpers, panel render with flags/mappings/signals/return events/source events, exactly one Refresh button/no trading controls, unavailable state + Retry, wiring guard).
- `help-coverage.test.ts` **16/16**.

Help PDF (`npm run build:help-pdf`) from Sprint 6 remains regenerated: 52 articles / 11 categories / 305 sections / 56 pages; served at `/help/Strategy-Factory-Detailed-Help-Guide.pdf` HTTP 200 `application/pdf` 1,526,874 bytes.

## 4. Live flags-OFF & governance checks (local dev)

API restarted on local PM2 (`kuber-alpha-api-8031`), healthy 200.

| Check | Result |
|---|---|
| `GET /api/route-a/health` (JWT) | 200 `status: DISABLED`, `flagsEnabledCount: 0`, `configurationErrors: []`, blockers `["ROUTE_A_FLAGS_DISABLED: all Route A feature flags are OFF"]`, flags all false, `hasServiceSecret: true`, `hasReturnCallbackSecret: false` |
| `GET /api/route-a/status` (JWT) | 200 `healthStatus: DISABLED`, flags all false, mappings 0, canonical summary all 0, `routeA` signal/return/source summaries all 0, `reconciliation {enabled:false, candidates:0}`, blockers flags-disabled |
| Secret leak check in health/status bodies | false (configured service secret value not present) |
| `POST /api/integration/kuber-alpha/route-a/return-events` (flags OFF) | 503 `ROUTE_A_RETURN_CALLBACK_DISABLED` |
| `POST /api/route-a/returns/reconcile` (flags OFF) | 503 `ROUTE_A_RECONCILIATION_DISABLED` |
| Unauth `GET /api/route-a/{health,status,return-events}` | 401 |
| `GET /api/strategies` | 200, 27 strategies, statuses `READY: 27` (0 ACTIVE) |
| Read-only DB check `kuber_alpha` | `Strategy` 27 all `READY`; approvals 27 `LIVE_APPROVED` + 81 historical `BLOCKED`; Route A table counts `0/0/0/0/0`; completed migrations 25 |
| `npm run verify:readiness` | exit 0, `passed: true` (14 checks) |
| Health/ready | `GET /api/health` 200; web `/login` 200 |

## 5. Pre-existing / skipped suites note

- Integration suites (`*.integration.spec.ts`) are skipped unless `TEST_DATABASE_URL` is set; with it unset the full backend run reports 12 skipped files / 65 skipped tests (including the new `route-a-persistence.integration.spec.ts`, 2 tests, which passed on the scratch DB above).
- No pre-existing failing backend or frontend tests were observed in these runs.
- The recorded 2/2 `route-a-persistence.integration.spec.ts` result above was run against the temporary scratch DB (`route_a_scratch_s7`). During earlier setup, one misconfigured `TEST_DATABASE_URL` attempt fell back to the local application database `kuber_alpha`; its `afterAll` cleanup ran and a post-run check confirmed **0 leftover rows** in `kuber_alpha` (`RouteAReturnEvent`, `RouteASourceEvent`, `IdempotencyRecord` scope `route-a-return-nonce`). Future runs must set `TEST_DATABASE_URL` to a temporary database only and verify before/after counts.

---

## 6. Post Kuber-response alignment verification (01 Jan 2027)

Ran after reviewing Kuber Alpha's `KUBER_ALPHA_ROUTE_A_E1_E8_RESPONSE_2027-01-01.md` and applying SF alignment changes (numeric-only `signal.token` in contract + source intake; callback shared-secret fallback warning; dedicated return-event subset test; docs):

```powershell
cd backend
npx vitest run src/__tests__/route-a-security-guard.spec.ts src/__tests__/route-a-return-flow.spec.ts `
  src/__tests__/route-a-canonical-push.spec.ts src/__tests__/route-a-signal-producer.spec.ts `
  src/__tests__/route-a-signal-dispatch.spec.ts src/__tests__/route-a-source-intake.spec.ts `
  src/__tests__/route-a-contract-matrix.spec.ts --maxWorkers=1
# 7 files passed; 91 tests passed (exit 0)

npx vitest run --maxWorkers=2
# Test Files  71 passed | 13 skipped (84)
# Tests       787 passed | 66 skipped (853)
# exit 0

node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
# exit 0

# frontend (fresh)
cd ../frontend
node node_modules/typescript/bin/tsc --noEmit --pretty false
# exit 0
npx vitest run --maxWorkers=2 --testTimeout=120000
# Test Files  54 passed (54)
# Tests       488 passed (488)
# exit 0
npx vitest run src/__tests__/route-a.test.tsx --environment=jsdom --maxWorkers=1 --testTimeout=120000
# 1 file passed; 6 tests passed

cd ../backend
npm run route-a:paper-preflight
# exit 1; readyForPaperE2E:false; 5 blockers + 1 warning
# blockers: flags not enabled; contract TBD; strategy allowlist empty; source IDs empty; PAPER signoff missing
# warning: ROUTE_A_RETURN_CALLBACK_SECRET_SHARED (shared service-secret fallback; dedicated recommended)
```

Post-alignment facts:
- `signal.token` accepts only positive Int64 numeric strings/integers; numeric strings normalised to canonical digits; non-numeric/zero/negative/decimal/out-of-Int64 rejected (`INVALID_SIGNAL_TOKEN`), and provider source intake holds non-numeric tokens (`ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` includes `signal.token`).
- HTTP 404 `SIGNAL_NOT_FOUND` status handling already covered by dispatch tests (UNKNOWN requeue same `signalId`/key/payload; accepted/pending mismatch flags without local overwrite).
- Return callback: synchronously `202`/`200` accepted outbox stays `ACCEPTED` using only Kuber's current `ORDER_*` subset; no `SIGNAL_ACCEPTED`/`TRADE`/`POSITION` callback is required (dedicated test added; full 10-type set remains accepted read-only).
- Callback secret: dedicated preferred, shared `KUBER_ALPHA_SERVICE_SECRET` PAPER fallback warns instead of blocking preflight; still blocked when no secret exists.
- All Route A flags remain OFF; contract status TBD; E1–E8 pending/blocked; no findings closed; Gate 4 NOT SIGNED; no external PAPER/live calls made.

---

## 7. Bug-fix / hardening verification (01 Jan 2027, post-audit)

Additional code fixes (Kuber-aligned contract validation, remote status mapping, callback secret precedence, GAP sequence watermark, canonical push retry fail-closed/aggregate status, source owner mismatch, frozen callback path) are recorded in `../BUGFIX_AND_HARDENING_2027-01-01.md`.

```powershell
cd backend
npx vitest run src/__tests__/route-a-security-guard.spec.ts src/__tests__/route-a-return-flow.spec.ts `
  src/__tests__/route-a-canonical-push.spec.ts src/__tests__/route-a-signal-producer.spec.ts `
  src/__tests__/route-a-signal-dispatch.spec.ts src/__tests__/route-a-source-intake.spec.ts `
  src/__tests__/route-a-contract-matrix.spec.ts --maxWorkers=1
# 8 files passed; 101 tests passed (exit 0) — includes route-a-dashboard.spec.ts

npx vitest run --maxWorkers=2
# Test Files  74 passed | 13 skipped (87)
# Tests       808 passed | 66 skipped (874)
# exit 0

node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
# exit 0

cd ../frontend
node node_modules/typescript/bin/tsc --noEmit --pretty false
# exit 0
npx vitest run src/__tests__/route-a-operational-dashboard.test.tsx src/__tests__/route-a-operator.test.tsx src/__tests__/route-a.test.tsx src/__tests__/help-coverage.test.ts --environment=jsdom --maxWorkers=1 --testTimeout=120000
# 4 files passed; 29 tests passed (2 + 3 + 8 + 16)

npx vitest run --maxWorkers=2 --testTimeout=120000
# Test Files  57 passed (57)
# Tests       508 passed (508)
# exit 0
```

Final integration pass facts: targeted 8 files/101 tests; backend full 74 passed/13 skipped files, 808 passed/66 skipped tests; frontend full 57 files/508 tests; frontend Route A/operator/dashboard/help 29/29; backend+frontend `tsc` exit 0; preflight fail-closed (exit 1, 5 blockers + 1 warning); flags OFF; no finding closed; Gate 4 NOT SIGNED; no DB/PAPER/live calls. Final report: `../STRATEGY_FACTORY_FINAL_INTEGRATION_READINESS_REPORT.md`.

---

## 8. AI developer completion pass verification (01 Jan 2027)

```powershell
cd backend
npx vitest run src/__tests__/route-a-canonical-push.spec.ts src/__tests__/route-a-source-intake.spec.ts `
  src/__tests__/route-a-signal-producer.spec.ts src/__tests__/route-a-signal-dispatch.spec.ts `
  src/__tests__/route-a-return-flow.spec.ts src/__tests__/route-a-security-guard.spec.ts `
  src/__tests__/route-a-contract-matrix.spec.ts src/__tests__/route-a-dashboard.spec.ts `
  src/__tests__/canonical-strategy-matrix.spec.ts --maxWorkers=1
# 9 files passed; 115 tests passed (Route A 8 files/102 + canonical matrix 13)

npx vitest run --maxWorkers=2
# Test Files  75 passed | 13 skipped (88)
# Tests       822 passed | 66 skipped (888)
# exit 0

node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
# exit 0

npm run route-a:paper-preflight
# exit 1; readyForPaperE2E:false; 5 blockers + 1 warning (unchanged fail-closed)
# flags OFF; contract TBD; no PAPER sign-off; no external calls

cd ../frontend
node node_modules/typescript/bin/tsc --noEmit --pretty false
# exit 0

npx vitest run src/__tests__/route-a.test.tsx src/__tests__/route-a-operator.test.tsx `
  src/__tests__/route-a-operational-dashboard.test.tsx src/__tests__/ui-ux-2027-01-01.test.ts `
  src/__tests__/help-coverage.test.ts --environment=jsdom --maxWorkers=1 --testTimeout=120000
# 5 files passed; 41 tests passed (route-a 8, operator 3, dashboard 2, UI guards 12, help 16)

npx vitest run --maxWorkers=2 --testTimeout=120000
# Test Files  57 passed (57)
# Tests       510 passed (510)
# exit 0
```

Completion-pass facts:
- New `canonical-strategy-matrix.spec.ts` **13/13** (producer/static matrix; documented PARTIAL gaps: advanced dynamic strikes need explicit strikePrice/Kuber-Vega capability; adjustment actions limited by Kuber static support; calendar/diagonal + parallel/customer runtime unverified).
- Source intake strengthened: strict positive-integer quantity/lots×lotSize, finite non-negative price/trigger (present-but-invalid rejected for every order type), mandatory owner-bound source binding (`ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED`); `route-a-source-intake.spec.ts` **16/16**.
- Canonical push **24/24** incl. fail-closed invalid/owner-mismatched ACK canonicalStrategyId rejection; producer 18, dispatch 16, return flow 13, security guard 11, contract matrix 3, dashboard 1.
- UI guard **12/12** incl. tightened sub-13px utility/CSS floor and truthful marketing/FAQ copy (removed "Paper Trading Engine" / "one-click live deployment" claims); frontend full **57 files / 510 tests**.
- Preflight still fail-closed: exit 1, `readyForPaperE2E:false`, 5 blockers + 1 warning; all Route A flags OFF; contract TBD; no PAPER/live/DB mutation; no finding closed; Gate 4 NOT SIGNED.
- Docs added: `../CANONICAL_STRATEGY_COMPATIBILITY_MATRIX.md`, `../GATED_HANDOFF_PACK_E1_E8.md`, `../CODE_COMPLETION_REPORT_2027-01-01.md`; `REVIEW_FOLLOWUP_2027-01-01.md` preserved unchanged.
- Clean-checkout verification at commit `a695740` (fresh git worktree; no source edits; frontend node_modules copied so Next webpack resolves normally):
  - backend `tsc --noEmit --incremental false` → exit 0
  - backend Route A targeted (8 files) + canonical matrix (1 file) → **9 files / 115 tests passed**, exit 0
  - backend `npm run build` → exit 0
  - clean preflight (no ignored local `.env`/secret config present) → **exit 1; readyForPaperE2E:false; 8 blockers / 0 warnings** (fail-closed, no live claims)
  - frontend `tsc --noEmit` → exit 0
  - frontend targeted Route A/operator/dashboard/UI guards/help → **5 files / 41 tests passed**, exit 0
  - frontend `npx next build` → **exit 0** (compiled production build)
- Pre-commit hook verified without `--no-verify` on commits `b2afee1` and `a695740` (`pre-commit: frontend tsc --noEmit` / `pre-commit: backend tsc --noEmit` ran and passed).
- Not run: scratch PostgreSQL integration (no schema/migration change in this pass; prior 27-migration / 66-test scratch evidence remains), Playwright/UI screenshots, PAPER/live validation (owner no-PAPER decision).

---

## 9. Review-follow-up verification (01 Jan 2027, commits `c0c834a`, `167f2a6`)

```powershell
# clean worktree at 167f2a6, backend
node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
# exit 0
node node_modules/vitest/vitest.mjs run --maxWorkers=2
# Test Files  70 passed | 16 skipped (86)
# Tests       769 passed | 83 skipped (852)
# exit 0
node node_modules/typescript/bin/tsc
# build exit 0 (emits dist; local node_modules/.bin shim absent in this shell)
node scripts/route-a-paper-preflight.cjs
# exit 1; readyForPaperE2E:false; 8 blockers / 0 warnings (no ignored local env/secrets)

# main working tree, backend
node node_modules/vitest/vitest.mjs run --maxWorkers=2
# Test Files  75 passed | 13 skipped (88)
# Tests       822 passed | 66 skipped (888)
# exit 0
node scripts/route-a-paper-preflight.cjs
# exit 1; readyForPaperE2E:false; 5 blockers + 1 warning (ignored local env exists; still fail-closed)
```

Review-follow-up facts:
- Sanitized tracked knowledgebase fixture `docs/historical-failure-intelligence/kuber-alpha-error-knowledgebase.json` (LAN IPs and dev-credential string redacted) committed; shared `docs/contract-parity/vectors.json` and `docs/phase3/contracts/indicator-conformance-vectors.v1.json` committed.
- Local-evidence suites skip with explicit warnings in a clean checkout (NIFTY-20 evidence: 3 skipped; risk calibration: 3 skipped; rule-evaluator master block: 2 skipped; strategy-engine-resolver master test: 1 skipped; ops-config: 8 skipped); main working tree has the artifacts and runs all of them (75/13 files, 822/66 tests).
- Clean full suite has 16 skipped files / 83 skipped tests = 13 integration DB-skip files (as main) + 3 skipped local-fixture files; two untracked unrelated test files present only in main (`architecture-layering.spec.ts`, `trading-holidays.spec.ts`) are absent in clean.
- `npx vitest` and `npm run build` (`tsc` shim) are unavailable in this shell because `backend/node_modules/.bin/vitest.cmd`/`tsc.cmd` shims are missing; commands were run directly through `node node_modules/vitest/vitest.mjs` and `node node_modules/typescript/bin/tsc` (environment issue only, not repo results).
- Owner-bound source binding impact documented for all source types and E4 in `SOURCE_ADAPTER_CONTRACT.md` / `SOURCE_CONNECTOR_MATRIX.md` / `GATED_HANDOFF_PACK_E1_E8.md`.
- Preflight blocker-count difference explained: local 5 blockers + 1 warning vs clean 8 blockers / 0 warnings (clean lacks ignored local env/secrets); its corresponding `sprint8-preflight.json` entry is environment-specific; both fail-closed, lower local count is not readiness.
