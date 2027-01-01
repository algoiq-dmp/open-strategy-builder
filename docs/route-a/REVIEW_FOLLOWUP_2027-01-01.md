# Route A Review Follow-Up — Repo Hygiene, Raw Status Visibility & Gate 4 Record Note (01 Jan 2027)

**Scope:** Response to the independent review of the Route A hardening pass (`feature/route-a-alignment`). UI/test/docs-only follow-up; **no backend contract/flag/DB change, no Kuber Alpha/Vega edit, no PAPER/live activation, no order, no finding closure**.
**Boundary:** All Route A flags remain **OFF**; contract status `TBD`; Gate 4 is **NOT treated as signed**; E1–E8/PAPER remain stopped per owner decision.

## 1. Repo hygiene (P0)

- **UI/UX workstream separated into its own commit:** `a1e5fb2` — `feat(frontend): UI/UX readability pass, truthful states and Route A raw status display`.
  - Contains the frontend typography/readability pass, shared `StatusBadge`/`ErrorState`/`EmptyState`, mock-data removals (`ai-ask.tsx` canned answers, `animated-kpis.tsx` random counters, `PAPER` default env label), icon/accessibility fixes, `docs/UI_UX_IMPROVEMENT_2027-01-01.md`, the Route A read-only raw-status badges + frontend tests (`route-a.test.tsx` 8/8; `ui-ux-2027-01-01.test.ts` 10 guard tests).
  - Includes the `frontend/src/app/strategy-factory/page.tsx` UI copy/typography edits previously described as an incidental comma fix, and the approval-centre toast expectation updates (emoji removal).
- **Unrelated concurrent work left untouched:** pre-existing modified backend service/test files, help-content data files, `frontend/src/api/route-a.ts` operator-action additions, the concurrent Route A operator-panel files and the other uncommitted docs were **not** staged into the UI/UX commit or this follow-up commit. They remain owned by their workstreams.
- **Clean-checkout verification:** performed on a fresh `git worktree` of this branch's HEAD after the follow-up commit (with read-only dependency junctions so no repository files were changed):
  - backend `npx tsc --noEmit` — exit 0
  - frontend `npx tsc --noEmit` — exit 0
  - backend Route A targeted tests (`route-a-canonical-push.spec.ts`, `route-a-signal-dispatch.spec.ts`) — pass
  - frontend Route A test (`route-a.test.tsx`) — 8/8 pass
  - Note: the clean worktree contains only committed files; the concurrent untracked operator-panel work is intentionally absent from this commit's clean tree.

## 2. Commit `79e5382` scope note

Commit `79e5382` (`fix(route-a): harden Kuber validation, status mapping, return flow and canonical push`) also contains the mechanical relocation of canonical strategy helpers into `backend/src/common/canonical-strategy/*` (~2,435 lines moved out of `backend/src/modules/strategies/*`, with import/re-export adjustments in `adjustment-plan.validation.ts`, `canonical-json.ts`, `canonical-strategy.exporter.ts` and `canonical-strategy.ts`). The extraction was required for compilation after concurrent edits; it is a code-move refactor, not Route A behavioural logic. Future hardening commits should stay narrowly scoped and avoid bundling unrelated refactors.

## 3. Raw Kuber status visibility (P1)

- **Status read model / reconciliation API** already persisted and returned `mainStatus` and `latestStatus` on signal outbox rows, and `reconcileSignal`/`reconcileSignals` returned `remoteStatus` with the raw Kuber value. Added dedicated assertions:
  - `backend/src/__tests__/route-a-signal-dispatch.spec.ts`: `reconcileSignal` for remote `FILLED`, `PARTIALLY_FILLED`, `CANCELLED` → local `ACCEPTED`, `remoteStatus` raw, `outbox.mainStatus`/`latestStatus` raw; `UNKNOWN_RECONCILIATION_REQUIRED` → local `REJECTED` with raw status, reason code and message preserved.
  - `backend/src/__tests__/route-a-canonical-push.spec.ts`: `getStatus` recent signal rows expose `status` (mapped), `mainStatus` and `latestStatus` (raw) plus `reasonCode`.
- **Read-only Route A status panel UI** (`frontend/src/components/route-a/route-a-status-panel.tsx`, helper `routeASignalRawStatuses`/`routeARemoteStatusTone` in `frontend/src/lib/route-a.ts`, tests in `frontend/src/__tests__/route-a.test.tsx`): when a row's raw Kuber status differs from the local mapped status, it now renders a separate `Kuber: <RAW>` badge (warning for `PARTIALLY_FILLED`/`CANCELLED`, success for `FILLED`, destructive for `UNKNOWN_RECONCILIATION_REQUIRED`/`REJECTED`) plus any `reasonCode — reasonMessage`. Operators no longer see a cancelled or partially filled signal as simply `ACCEPTED`. Local mapping semantics are unchanged.
- **No backend source file was changed by this follow-up** — only test assertions, the read-only presentation helper/panel (in the UI commit) and docs.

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
| Clean worktree verification | backend + frontend `tsc` exit 0; targeted tests pass (details above) |
| Flags / live state | unchanged: all Route A flags OFF; no external calls; no Kuber Alpha config edit; no activation/orders |
