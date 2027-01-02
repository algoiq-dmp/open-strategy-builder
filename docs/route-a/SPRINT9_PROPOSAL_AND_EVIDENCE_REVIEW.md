# Route A — Evidence Review & Sprint 9 Proposal (Planning Only)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Status:** **REVIEW + PLANNING ONLY — no application code, flags, database or external PAPER actions performed.**
**Context:** The approved Route A plan covers Sprints 0–8 only. Sprint 8 (PAPER E2E) remains **BLOCKED** at the entry gate (`SPRINT8_ENTRY_GATE_PREFLIGHT.md`; E1–E8 + written PAPER sign-off missing). No Sprint 9 is defined in the approved plan. This document records an evidence-quality review and proposes optional non-external Sprint 9 scope for approval.

**Status update (01 Jan 2027, Sprint 10):** The recommended **Option 9A (documentation/contract closeout)** was delivered as the Sprint 10 documentation closeout — see `SPRINT10_DOCUMENTATION_CLOSEOUT_REPORT.md` and the new `BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md`, `CONTRACT_V1_RC1_RESPONSE.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md`. Options **9B** (local simulator rehearsal) and **9C** (non-Route-A backlog) remain unimplemented proposals. Sprint 8 remains BLOCKED; no finding status changed; Gate 4 NOT SIGNED.

---

## 1. Executive summary

- **Evidence verdict: PASS for internal scope only.** Counts, migrations, scratch-DB checks, rollback drill, flags-OFF live proof and governance/readiness state match the recorded Sprint 7 evidence and current read-only rechecks.
- **No finding closure:** SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL; Stage 2 boundary preserved. Gate 4 **NOT SIGNED**; 27 strategies `READY` / 0 ACTIVE; Route A tables 0 rows.
- **Review found 6 documentation/evidence-quality gaps** (none invalidate the internal code/test evidence; two are wording/accuracy fixes):
  1. Sprint 0 planned documents were never created (`BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md`, `CONTRACT_V1_RC1_RESPONSE.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md`) — partly substituted by the audit/plan/matrix/completion docs, but the formal baseline record, RC1 response/assumption log, PAPER test strategy plan and acknowledgement are missing.
  2. `COMMANDS_AND_RESULTS.md` previously overstated that the persistence spec "was never pointed at the application database"; a misconfigured first attempt touched local `kuber_alpha`, cleaned up and left 0 rows. **Already corrected in the evidence file during this review.**
  3. `sprint8-preflight.json` `noExternalCallsMade: true` applies to the script itself; manual read-only local Gateway probes (`/api/health`, unsigned/signed S6 health) were performed in the preflight and are documented in `SPRINT8_ENTRY_GATE_PREFLIGHT.md`. Clarify wording if the JSON is consumed externally.
  4. Several contract assumptions remain unconfirmed by the Kuber owner: S6 approval status mapping (`PAPER_APPROVED`/`LIVE_APPROVED` → `APPROVED`, `BLOCKED` → `REJECTED`, else `PENDING`), `definitionSha256` scope, `externalStrategyId` convention (`SF-STRAT-<strategyId>`), callback service id `kuber-alpha` and secret fallback policy. They are listed as blockers E3/E6/E7 but should be consolidated in one RC1 response/confirmation document.
  5. Evidence is internal (mocks/scratch DB) only; completion report is a draft and no PAPER samples exist. This is stated honestly throughout, but the missing Sprint 0 PAPER test-strategy plan weakens Sprint 8 readiness.
  6. Minor verification-scope notes: `prisma validate` was not recorded in Sprint 7 (schema unchanged since Sprint 5; a from-zero `migrate deploy` of all 25 migrations passed), and only the Route A persistence integration spec was run on scratch in Sprint 7 (other integration suites remain skipped without `TEST_DATABASE_URL`).
- **Secret scan:** 19 files under `docs/route-a` scanned against 10 sensitive env values from ignored local env — **0 hits**.
- **Proposed Sprint 9 options (for approval, no implementation started):**
  - **9A — Evidence/documentation closeout (recommended first, low risk):** create the missing Sprint 0/contract docs, consolidate RC1 confirmation questions, correct evidence wording, add evidence traceability checklist.
  - **9B — Local two-service PAPER-like simulator rehearsal (optional):** run SF HTTP endpoints end-to-end in an isolated local harness against a local mock Main Kuber Alpha (RC1 `POST signals`/`GET status` + signed callback sender + Rulebook/Risk/Vega mock) with flags enabled only for a loopback test runtime; produces rehearsal/drill automation evidence but **does not** close findings or substitute for PAPER E2E.
  - **9C — Non-Route-A backlog clearance (optional):** P0-02 Ka2 mapping, P0-03/P1-02 Vega readiness/probe, P1-04 legacy templates/library, P1-05 tests remainder.
- **Recommendation:** approve **9A now** (documentation only) while E1–E8 remain outstanding; only pursue **9B** if the owner explicitly wants rehearsal automation before PAPER inputs arrive, with clear "internal simulation only" labelling. Sprint 8 stays the gating path for finding closure.

---

## 2. Review method & rechecks performed

Local read-only review; no app code/flags/DB mutations/external PAPER calls:

1. Re-read approved plan (`ROUTE_A_SPRINT_PLAN_2027-01-01.md`), completion report draft, evidence pack (`docs/route-a/evidence/*`), Sprint 1–6 reports, runbook, Sprint 8 preflight, source connector matrix.
2. Cross-checked recorded numbers against test/source inventory and current read-only state:
   - Backend Route A spec test counts sum to **90** unit/contract tests; `route-a-persistence.integration.spec.ts` adds **2** gated tests. Full backend recorded **69 files / 777 passed / 65 skipped**; full frontend **53 files / 482 passed**; help coverage **16/16**.
   - Migration folders count **25**; local `kuber_alpha` completed migrations **25**; Route A tables counts **0/0/0/0/0**; strategies **27** (all READY).
   - Live SF API `GET /api/route-a/health` → 200 `DISABLED`, flags all false; `verify:readiness` → `passed: true` (14/14).
   - Help PDF regenerated in Sprint 6 and served 200 `application/pdf`; public file size 1,526,874 bytes.
3. Secret scan: read ignored local `backend/.env.local` sensitive keys (`KUBER_ALPHA*`, `ROUTE_A*`, `JWT*`, `ENCRYPTION*`, `LLM*`, `SURYA*`, `GANESH*`, `TALKOPTIONS*`) and searched 19 files under `docs/route-a` for their values (values never printed) → **0 hits**.
4. Checked presence of Sprint 0 task-3 documents → all 5 **missing** (`BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md`, `CONTRACT_V1_RC1_RESPONSE.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md`).
5. Reviewed `COMMANDS_AND_RESULTS.md` §5 claim against earlier run history → corrected the inaccurate "never pointed at application database" sentence; confirmed 0 leftover rows in local `kuber_alpha` for Route A tables/nonce scope.

---

## 3. Evidence review scorecard

| Evidence area | Recorded claim | Review result | Notes |
|---|---|---|---|
| Backend unit/contract tests | 69 files passed / 12 skipped; 777/65 | **Consistent (from Sprint 7 run; no app code changed since)** | Sprint 8 additions are script/docs only; no re-run required for review |
| Route A targeted suites | 90/90 (+2 integration gated) | **Confirmed by spec inventory** | 19+18+14+14+11+11+3 = 90; integration 2 |
| Frontend suite | 53 files / 482 passed | **Consistent** | No frontend changes Sprints 7–8 |
| Scratch PostgreSQL from zero | 25/25 migrations; 5 tables + 4 columns | **Recorded in Sprint 7 evidence** | Scratch DB dropped; local DB 25 completed migrations |
| Rollback drill | 0 RouteA tables; legacy tables preserved; exit 0 | **Recorded** | SQL in runbook matches migration objects |
| Route A persistence integration | 2/2 on scratch DB | **Recorded** | Corrected note about earlier misconfigured attempt (0 leftovers); future runs scratch-only |
| Live flags OFF / secret redaction | 200 DISABLED; flags false; no secret leak; callback/reconcile 503; unauth 401 | **Rechecked live** | Current live status still flags OFF, Route A tables 0 rows |
| Governance/readiness | 27 READY / 0 ACTIVE; 27 LIVE_APPROVED + 81 historical BLOCKED; 14/14 verify | **Rechecked** | `verify:readiness` exit 0; 0 route-a rows |
| Help PDF | 52 articles, 11 categories, 305 sections, 56 pages; served 200 | **Recorded Sprint 6/7** | Public file present 1,526,874 bytes |
| Secret scan of evidence | No secrets | **Confirmed** 19 files × 10 sensitive env vars → 0 hits | Values not printed |
| Sprint 0 required docs | Plan §6 Sprint 0 task 3 | **GAP (missing 5 docs)** | See G-1 |
| Sprint 8 entry gate | Blocked; preflight exit 1; signed S6 401; no Route A endpoints | **Rechecked Sprint 8** | No PAPER call/mutation; E1–E8 open |

### Gaps & recommended corrections

| ID | Type | Gap | Recommendation |
|---|---|---|---|
| G-1 | Documentation gap | Missing Sprint 0 docs (`BASELINE.md`, `ROUTE_A_GAP_ANALYSIS.md`, `CONTRACT_V1_RC1_RESPONSE.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `ACKNOWLEDGEMENT.md`) | Sprint 9A: create concise, accurate versions from existing evidence/plan; clearly mark original historical docs as reconstructed 01 Jan 2027 |
| G-2 | Accuracy fix | Persistence spec run history overstatement | **Fixed in this review** (`COMMANDS_AND_RESULTS.md` §5) |
| G-3 | Wording/clarity | `sprint8-preflight.json` `noExternalCallsMade` refers to script scope while manual read-only local probes were documented separately | Add clarification note in preflight report/README (or add `manualReadOnlyProbes` field on next regeneration); do not imply zero local network activity |
| G-4 | Contract confirmation | S6 approval mapping, `definitionSha256` scope, `externalStrategyId` convention, callback service id/secret fallback not confirmed by Kuber owner | Sprint 9A: `CONTRACT_V1_RC1_RESPONSE.md` with assumptions and numbered owner questions (E3/E6/E7) |
| G-5 | PAPER readiness | No `PAPER_TEST_STRATEGY_PLAN.md` selecting strategies/expected outcomes/source events | Sprint 9A: draft plan with candidate strategies (27 READY) requiring owner selection; no fabricated selections |
| G-6 | Verification scope note | `prisma validate` not recorded Sprint 7; only Route A integration spec run on scratch | Optional Sprint 9 verification note: run `prisma validate`, optionally run select existing integration suites on scratch DB if desired; document skipped suites honestly |

---

## 4. Sprint 9 proposal (planning only — awaiting approval)

Because Sprints 0–8 are the only approved route-a sprints and Sprint 8 is blocked, no Sprint 9 code should start without explicit scope approval. Options:

### Option 9A — Evidence & Contract Documentation Closeout (recommended; no runtime code)
**Goal:** close the documentation/evidence gaps without changing runtime behaviour or claiming external evidence.
**Scope:**
1. Create `docs/route-a/BASELINE.md` (baseline branch/HEAD, dirty-tree note, recorded baseline commands/counts with date and provenance, reference to Sprint 7 evidence).
2. Create `docs/route-a/ROUTE_A_GAP_ANALYSIS.md` (summary linking `RA-A01..RA-A12` to sprint delivery and honest remaining external gaps; no duplication of audit).
3. Create `docs/route-a/CONTRACT_V1_RC1_RESPONSE.md` (contract assumptions + open questions for Kuber owner: RC1 endpoints/examples, S6 approval mapping, `definitionSha256` scope, `externalStrategyId` convention, callback service id/secret/key choice, reconciliation expectations, rate limits/timeouts, error codes; marked assumptions pending sign-off).
4. Create `docs/route-a/PAPER_TEST_STRATEGY_PLAN.md` (candidate strategies from 27 READY, required owner selection, expected Rulebook/Risk outcomes, source event examples, evidence checklist; **no fabricated selections**).
5. Create `docs/route-a/ACKNOWLEDGEMENT.md` (roles/responsibilities, external input owners, status pending confirmation; no fabricated signatures).
6. Apply G-3 wording clarifications and update manifest/index/D-25; secret-scan docs.
**Exit:** all Sprint 0 docs present and consistent with evidence; no code/runtime/DB/flag changes; no finding status change; Gate 4 NOT SIGNED.
**Effort:** small; low risk. **Does not unblock Sprint 8.**

### Option 9B — Local Two-Service PAPER-like Simulator Rehearsal (optional internal only)
**Goal:** rehearse the SF side end-to-end over real HTTP against a local mock Main Kuber Alpha in an isolated test environment, as rehearsal/drill automation.
**Scope (if explicitly approved):**
- Local mock Main server implementing RC1 `POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status`, S6 health/status/strategy endpoints with service-auth verification, plus signed return-event sender and mock Rulebook/Risk/Vega outcomes.
- Run SF in an isolated local PAPER-mode test harness against loopback mock with temporary/test data, capturing redacted request/response and correlation evidence.
- Failure drill automation (unapproved/unmapped, timeout/503, Rulebook reject, callback duplicate/replay/gap, no direct fallback).
- Explicit labels: **local simulation, not PAPER E2E; findings stay OPEN/PARTIAL**.
**Risks/controls:** must not touch live/local production-like DB or flags in the running API; use isolated test DB/ports/process; startup/PAPER guards; architecture guard; no activation/orders.
**Effort:** medium-high. **Does not close findings or substitute for Sprint 8.**

### Option 9C — Non-Route-A backlog clearance (optional)
Existing pending items outside Route A (e.g., P0-02 Ka2 registry/sub-login mapping, P0-03 Vega RuleBook PAPER readiness/probe, P1-02 daily Vega probe, P1-04 legacy templates/library repair-vs-retire, P1-05 tests remainder). Would require separate scoping; unrelated to Route A finding closure.

### Recommendation
Approve **9A** now (documentation-only closeout). Keep Sprint 8 as the only path to PAPER evidence/finding closure; revisit **9B** only if rehearsal automation is desired while E1–E8 remain outstanding. Do not start **9C** unless prioritized.

---

## 5. Guardrails for any Sprint 9

- All Route A flags remain **OFF** in the live/runtime env unless written PAPER sign-off + E1–E8 are supplied; PAPER-only, non-production.
- No finding may be marked closed on documentation, unit/contract tests, scratch DB or local simulation evidence.
- No fabricated approvals, connections, PAPER samples or signatures; Gate 4 remains **NOT SIGNED**.
- No changes to production config/secrets/DB; no activation/orders; no direct Middleware/Vega/broker path in SF.
- Any new/changed docs/evidence: secret scan, consistent counts, redacted samples, uncommitted-branch note.
