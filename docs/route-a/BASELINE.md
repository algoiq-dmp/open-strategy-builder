# Route A Alignment — Baseline Record

**Date reconstructed:** 01 Jan 2027 (Sprint 10 documentation closeout)
**Status:** Reconstructed from existing approved plan, sprint reports and evidence pack. The original Sprint 0 task-3 baseline file was not created at the start of the programme; this document records the known history without inventing unrecorded measurements.

---

## 1. Repository and branch baseline

| Item | Recorded value |
|---|---|
| Repository | `E:\algo strategy builder` |
| Baseline `master` HEAD | `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c` |
| Route A branch | `feature/route-a-alignment` (created from the baseline HEAD; changes uncommitted/unpushed) |
| Pre-existing working tree | Dirty before Route A work (~365+ paths noted at planning time); **not reset**; Route A changes coexist with pre-existing uncommitted changes |
| Route A commits | None created in this programme run; all delivered files remain in the working tree on the feature branch |

**Warning:** do not treat the working tree as a clean Route A-only diff. `git status` includes pre-existing modifications/untracked paths. No destructive git operation, reset or force-push was performed.

---

## 2. Reference baseline at planning time (from approved plan §2.1, not re-run in Sprint 0)

Recorded in `ROUTE_A_SPRINT_PLAN_2027-01-01.md` as prior baseline reference (01 Jan 2027):
- Backend unit/contract: **685 passed / 63 skipped**
- Frontend: **52 files / 476 passed**
- Both `tsc` clean
- Scratch integration reference: **11 suites / 63 tests**
- Help coverage: **16/16**
- Ops config: **8/8**
- Live readiness: **14/14**

These numbers are historical reference only; the current measured post-internal-sprint state is below.

---

## 3. Current baseline after Sprints 0–7 (internal verification, 01 Jan 2027)

Source: `docs/route-a/evidence/COMMANDS_AND_RESULTS.md` and `route-a-evidence.json` (Sprint 7).

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | exit 0 |
| Backend `npm run build` | exit 0 |
| Backend full suite (`npx vitest run --maxWorkers=2`) | **69 files passed / 12 skipped (81); 777 passed / 65 skipped (842)** |
| Route A targeted suites | **90/90** (canonical push 19, signal producer 18, signal dispatch 14, source intake 14, return flow 11, security/arch guard 11, contract matrix 3) |
| Route A scratch PostgreSQL integration spec | **2/2 passed** on temporary scratch DB only (gated by `TEST_DATABASE_URL`) |
| Prisma validate | `The schema at prisma\schema.prisma is valid` (exit 0; rechecked Sprint 10) |
| Migrations | 25 repository migrations; 25 completed on local `kuber_alpha`; 25/25 applied from zero on temporary scratch PostgreSQL 17 in Sprint 7 |
| Rollback drill (scratch) | Route A tables/columns removed; 0 `RouteA*` tables remain; legacy `Strategy`/`IdempotencyRecord`/`StrategySyncOutbox` preserved; exit 0 |
| Frontend `tsc --noEmit` | exit 0 |
| Frontend full suite | **53 files passed; 482 passed** |
| Help coverage | **16/16** |
| Help PDF | 52 articles / 11 categories / 305 sections / 56 pages; served 200 `application/pdf` (1,526,874 bytes) |
| Live Route A flags | all OFF (`DISABLED`) — `GET /api/route-a/health` 200; `/api/route-a/status` 200 flags false, tables 0 rows |
| Live fail-closed actions | callback `POST /api/integration/kuber-alpha/route-a/return-events` 503; `POST /api/route-a/returns/reconcile` 503; unauth Route A reads 401 |
| Governance/readiness | 27 strategies all `READY`; 0 ACTIVE; approvals 27 `LIVE_APPROVED` + 81 historical `BLOCKED`; `npm run verify:readiness` **14/14 passed** |
| Gate 4 | **NOT SIGNED**; live trading NOT AUTHORISED |
| External PAPER evidence | **None** — Sprint 8 blocked at entry gate (E1–E8 + written PAPER sign-off) |

---

## 3a. Update after Sprint 9B/9C (01 Jan 2027)

- Route A schema bugfix migrations `20270105000000_route_a_signal_idempotent_replay` and `20270105000001_route_a_signal_last_error_code` were added after the 9B local simulator rehearsal found missing Prisma fields; completed migrations on local dev are now **27**.
- Post-9B/9C measured state: backend full **71 files passed / 13 skipped (84); 786 passed / 66 skipped (852)**; frontend full **54 files / 488 passed**; scratch integration **13 files / 66 tests passed** from zero (27 migrations); help PDF 52 articles/305 sections/57 pages; 27 strategies READY / 0 ACTIVE; Route A tables `0/0/0/0/0`; flags OFF; Gate 4 NOT SIGNED.

## 4. Reference commands

```powershell
# backend
cd backend
node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
npm run build
npx vitest run --maxWorkers=2
npx prisma validate
npm run verify:readiness
npm run route-a:paper-preflight   # exits 1 (blocked) until E1-E8 + sign-off supplied

# frontend
cd frontend
node node_modules/typescript/bin/tsc --noEmit --pretty false
npx vitest run --maxWorkers=2 --testTimeout=120000
npm run build:help-pdf
```

Integration suites are skipped unless `TEST_DATABASE_URL` is set; never point `TEST_DATABASE_URL` at the application database. Use a temporary scratch database only.

---

## 5. Known baseline limitations

- Working tree is dirty/uncommitted; `git diff` includes both pre-existing changes and Route A work.
- Sprint 0 planning documents were originally missing; they were reconstructed in Sprint 10 (`BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md`, `CONTRACT_V1_RC1_RESPONSE.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md`) from existing evidence. No historical measurement was fabricated.
- No external PAPER integration has been executed; all contract evidence is local mocks/fakes plus temporary scratch PostgreSQL.
