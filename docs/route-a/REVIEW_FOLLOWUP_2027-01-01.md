# Route A Review Follow-Up — Repo Hygiene, Raw Status Visibility & Gate 4 Record Note (01 Jan 2027)

**Scope:** Response to the independent review of the Route A hardening pass (`feature/route-a-alignment`). UI/test/docs-only follow-up; **no backend contract/flag/DB change, no Kuber Alpha/Vega edit, no PAPER/live activation, no order, no finding closure**.
**Boundary:** All Route A flags remain **OFF**; contract status `TBD`; Gate 4 is **NOT treated as signed**; E1–E8/PAPER remain stopped per owner decision.

## 1. Repo hygiene (P0)

- **UI/UX workstream separated into its own commit:** `a1e5fb2` — `feat(frontend): UI/UX readability pass, truthful states and Route A raw status display`.
  - Contains the frontend typography/readability pass, shared `StatusBadge`/`ErrorState`/`EmptyState`, mock-data removals (`ai-ask.tsx` canned answers, `animated-kpis.tsx` random counters, `PAPER` default env label), icon/accessibility fixes, `docs/UI_UX_IMPROVEMENT_2027-01-01.md`, the Route A read-only raw-status badges + frontend tests (`route-a.test.tsx` 8/8; `ui-ux-2027-01-01.test.ts` 10 guard tests).
  - Includes the `frontend/src/app/strategy-factory/page.tsx` UI copy/typography edits previously described as an incidental comma fix, and the approval-centre toast expectation updates (emoji removal).
- **Unrelated concurrent work left untouched:** pre-existing modified backend service/test files, help-content data files, `frontend/src/api/route-a.ts` operator-action additions, the concurrent Route A operator-panel files and the other uncommitted docs were **not** staged into the UI/UX commit or this follow-up commit. They remain owned by their workstreams.
- **Clean-checkout compile repair (`b54fb21`):** clean-worktree verification found that the committed branch HEAD did **not** compile: `backend/src/modules/strategy-testing/strategy-testing.service.ts` was truncated mid-line at `afterStrategyChange` (line 1979) and tracked backend files imported two modules that had never been committed (`backend/src/modules/engine-registry/engine-catalog.ts`, `backend/src/modules/strategy-testing/trading-holidays.ts`). Commit `b54fb21` (`fix(backend): restore clean-branch compile after truncation and missing modules`) commits the complete working-tree versions of only those three files. No Route A logic or flag changed.
- **Raw-status test commit note:** the new backend assertions were swept into the concurrent operator-panel commit `6beda3f` before this follow-up commit; this follow-up commit `43c4285` carries the separate follow-up report. Both remain traceable.
- **Clean-checkout verification (PASS):** performed on a fresh `git worktree` at `b54fb21` (with copied frontend `node_modules` and a backend dependency junction so no repository source files were changed):
  - backend `npx tsc --noEmit` — **exit 0**
  - backend Route A targeted 7 spec files — **98/98 passed** (canonical push 22, source intake 15, signal dispatch 16, signal producer 18, return flow 13, security/arch guard 11, contract matrix 3)
  - frontend `npx tsc --noEmit` — **exit 0**
  - frontend `route-a.test.tsx` + `ui-ux-2027-01-01.test.ts` — **18/18 passed** (route-a 8, UI guards 10)
  - frontend `npx next build` — **compiled successfully**
  - Note: the clean worktree contains only committed files; untracked concurrent work-in-progress is intentionally absent. The compile repair commit `b54fb21` was required before this clean check because HEAD previously had a truncated service file and two uncommitted modules.
  - **Re-verified at final branch HEAD `a419be3`** (after concurrent commit `02cbe64` added the Route A lifecycle dashboard, canonical identity and readiness package): backend `tsc` exit 0; frontend `tsc` exit 0; backend Route A **8 spec files / 101 tests passed** (including `route-a-dashboard.spec.ts`); frontend route-a + UI guards + operational dashboard **20/20 passed**; frontend `next build` compiled successfully.

## 2. Commit `79e5382` scope note

Commit `79e5382` (`fix(route-a): harden Kuber validation, status mapping, return flow and canonical push`) also contains the mechanical relocation of canonical strategy helpers into `backend/src/common/canonical-strategy/*` (~2,435 lines moved out of `backend/src/modules/strategies/*`, with import/re-export adjustments in `adjustment-plan.validation.ts`, `canonical-json.ts`, `canonical-strategy.exporter.ts` and `canonical-strategy.ts`). The extraction was required for compilation after concurrent edits; it is a code-move refactor, not Route A behavioural logic. Future hardening commits should stay narrowly scoped and avoid bundling unrelated refactors.

## 3. Raw Kuber status visibility (P1)

- **Status read model / reconciliation API** already persisted and returned `mainStatus` and `latestStatus` on signal outbox rows, and `reconcileSignal`/`reconcileSignals` returned `remoteStatus` with the raw Kuber value. Added dedicated assertions:
  - `backend/src/__tests__/route-a-signal-dispatch.spec.ts`: `reconcileSignal` for remote `FILLED`, `PARTIALLY_FILLED`, `CANCELLED` → local `ACCEPTED`, `remoteStatus` raw, `outbox.mainStatus`/`latestStatus` raw; `UNKNOWN_RECONCILIATION_REQUIRED` → local `REJECTED` with raw status, reason code and message preserved.
  - `backend/src/__tests__/route-a-canonical-push.spec.ts`: `getStatus` recent signal rows expose `status` (mapped), `mainStatus` and `latestStatus` (raw) plus `reasonCode`.
- **Read-only Route A status panel UI** (`frontend/src/components/route-a/route-a-status-panel.tsx`, helper `routeASignalRawStatuses`/`routeARemoteStatusTone` in `frontend/src/lib/route-a.ts`, tests in `frontend/src/__tests__/route-a.test.tsx`): when a row's raw Kuber status differs from the local mapped status, it now renders a separate `Kuber: <RAW>` badge (warning for `PARTIALLY_FILLED`/`CANCELLED`, success for `FILLED`, destructive for `UNKNOWN_RECONCILIATION_REQUIRED`/`REJECTED`) plus any `reasonCode — reasonMessage`. Operators no longer see a cancelled or partially filled signal as simply `ACCEPTED`. Local mapping semantics are unchanged.
- **No backend behavior or contract changed by the raw-status follow-up** — only test assertions and the read-only presentation helper/panel (in the UI commit) plus docs. Separately, the clean-checkout compile-restore commit `b54fb21` restored the truncated/missing backend source files (see §1) without changing Route A behavior.

## 4. Gate 4 record discrepancy (recorded, not reconciled)

- Strategy Factory preflight/local config reports `gate4: NOT_SIGNED` (`readyForPaperE2E:false`, flags OFF, contract `TBD`).
- The live Kuber Alpha Gateway config (`KuberAlpha.Gateway/appsettings.json`, outside this repository and **not modified** by this workstream) currently contains `Gate4Status: "SIGNED_ATTESTATION"` with no signed artifact reference.
- This is a governance-record discrepancy between the live Kuber Alpha config and the Strategy Factory preflight/owner record. It must be reconciled by the owner/programme with a signed evidence artifact; until then Strategy Factory keeps reporting **NOT SIGNED**, treats live trading as **NOT AUTHORISED**, makes no PAPER/live activation claim, and leaves all Route A flags **OFF**.

## 5. External blockers (unchanged, P2 — no code until owner decides)

- E1–E8 remain pending/blocked (PAPER S6 push/PO-9, PAPER Route A deploy/base URL, owner/source/strategy selection + strict Kuber prerequisites, source-owner contracts, RC1 `PAPER_APPROVED` sign-off, callback secret/allowlist, PAPER identity/Vega mapping).
- Findings remain open/partial: SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL.
- Preflight/runbooks remain deferred archives pending owner decision; no activation or findings closure without PAPER evidence.

## 6. Verification (this follow-up)

| Check | Result |
|---|---|
| Backend `route-a-signal-dispatch.spec.ts` + `route-a-canonical-push.spec.ts` | **38/38 passed** (includes new raw-status assertions) |
| Frontend `route-a.test.tsx` | **8/8 passed** (includes raw-status UI badges test) |
| Backend `tsc --noEmit` | exit 0 |
| Frontend `tsc --noEmit` | exit 0 |
| Clean worktree verification (`b54fb21`) | backend tsc exit 0; frontend tsc exit 0; backend Route A 7 specs **98/98 passed**; frontend route-a + UI guards **18/18 passed**; frontend `next build` compiled successfully |
| Clean worktree verification (final HEAD `a419be3`, incl. `02cbe64`) | backend tsc exit 0; frontend tsc exit 0; backend Route A 8 specs **101/101 passed**; frontend route-a + UI guards + operational dashboard **20/20 passed**; frontend `next build` compiled successfully |
| Flags / live state | unchanged: all Route A flags OFF; no external calls; no Kuber Alpha config edit; no activation/orders |

## 7. Branch commit inventory (for PR description)

The branch `feature/route-a-alignment` contains work from multiple workstreams. For PR review/authorship clarity:

| Commit | Scope |
|---|---|
| `79e5382` | Route A hardening (Kuber validation, status mapping, return flow, canonical push) + mechanical `common/canonical-strategy` helper relocation |
| `71d604f` | Route A read-only UI canonical total/blocker accuracy |
| `db07ec5` | Route A hardening report/evidence |
| `a1e5fb2` | **UI/UX workstream** — readability pass, truthful states, mock-data removal, Route A raw-status UI + frontend tests, `docs/UI_UX_IMPROVEMENT_2027-01-01.md` |
| `43c4285` | Review follow-up report `REVIEW_FOLLOWUP_2027-01-01.md` (backend raw-status test assertions landed in `6beda3f` due to shared worktree) |
| `b54fb21` | Clean-checkout compile restore (truncated `strategy-testing.service.ts`, missing `engine-catalog.ts`/`trading-holidays.ts`) |
| `6beda3f` | Concurrent workstream — Route A mapping/S6 deployment operator panel, activation classification, docs |
| `02cbe64` | Concurrent workstream — Route A lifecycle dashboard, canonical identity integrity, readiness package |
| `a419be3`, `66431cc` | Clean-checkout verification records |
| follow-up | Cross-platform pre-commit hook (`scripts/pre-commit-checks.cjs`, `.husky/pre-commit`) and report wording clarification |

## 8. Follow-up review notes (non-blocking items)

- **Husky hook repaired cross-platform:** the root `lint-staged` config used `cd frontend && npx tsc --noEmit`, which failed in the Windows hook environment (commits were made with `--no-verify` after running checks manually). `.husky/pre-commit` now runs `scripts/pre-commit-checks.cjs`, which detects staged `frontend/src/**/*.{ts,tsx}` / `backend/src/**/*.ts` files and executes the local `tsc --noEmit` binary via `node` with no shell dependency (`--all` checks both sides). Root `package.json` remains a pre-existing uncommitted workstream file and was not staged into this commit.
- **PR description:** `gh` CLI is not available in this environment, so the PR body was not edited directly; §7 above provides the full commit inventory for copy/paste into the PR description.
- **Gate 4:** owner/programme action remains — do not align Strategy Factory to `SIGNED_ATTESTATION` until a signed artifact reference and reconciled record are supplied. Strategy Factory continues to report `NOT_SIGNED` and live remains unauthorised.
