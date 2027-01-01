# Route A PAPER Test Strategy Plan (Draft — Owner Selection Required)

**Date:** 01 Jan 2027 (Sprint 10 documentation closeout)
**Status:** **DRAFT / NOT SELECTED / NOT EXECUTED** — reconstructed from Sprint 0 plan requirements and existing readiness state. No PAPER strategy or expected outcome has been fabricated or approved.
**Precondition:** Sprint 8 can run only after E1–E8 inputs and written PAPER sign-off (`SPRINT8_ENTRY_GATE_PREFLIGHT.md`, `PAPER_E2E_RUNBOOK.md`). PAPER-only; Gate 4 NOT SIGNED.

---

## 1. Candidate strategy pool (read-only state as of 01 Jan 2027)

Local `kuber_alpha` has **27 strategies, all `READY`, 0 ACTIVE**, no Route A mappings (`RouteAStrategyMapping` 0 rows). All are candidates only; **none is selected or PAPER-mapped** for Route A E2E yet. Owner must explicitly select the PAPER test subset and confirm ownerSubLogin/sourceId/externalStrategyId/canonical strategy lifecycle.

| Group | Count | Candidate IDs / names |
|---|---|---|
| Master testing strategies | 5 | `mst-01-nifty-momentum-breakout` (MST-01 NIFTY Momentum Breakout - Option Buying); `mst-02-nifty-bull-call-spread` (MST-02 NIFTY Bull Call Spread - Multi-Leg Debit); `mst-03-nifty-bear-put-spread` (MST-03 NIFTY Bear Put Spread - Multi-Leg Debit); `mst-04-nifty-iron-condor` (MST-04 NIFTY Iron Condor - Four-Leg Defined Risk); `mst-05-nifty-volatility-premium` (MST-05 NIFTY Volatility & Premium Management - Defined Risk) |
| n20 strategies | 20 | `n20-01-nifty-bull-call-spread` … `n20-20-nifty-broken-wing-butterfly` (N20-01…N20-20 NIFTY option strategies; full list in local Strategy table and Strategy Bank) |
| Demo strategies | 2 | `demo-short-straddle` (NIFTY Short Straddle); `demo-long-strangle` (BANKNIFTY Long Strangle) |

Suggested minimum selection for PAPER E2E coverage (owner to confirm/adjust; **not selected**):
- 1 single-leg/option-buying style (e.g., candidate MST-01),
- 1 defined-risk multi-leg spread (e.g., candidate MST-02/03 or MST-04),
- 1 four-leg/volatility strategy (e.g., candidate MST-04/MST-05).
Selection must be recorded in §2 before enabling any Route A flag.

---

## 2. PAPER selection table (to be completed by owner — currently blank)

| Field | Required value / owner confirmation |
|---|---|
| PAPER environment & base URL | E2 PAPER Main Kuber Alpha URL (Route A endpoints implemented in Kuber code `Ka2RouteAController`/`Ka2RouteASignalService`, not yet deployed/restarted); E1 PAPER S6 `PushEnabled=true` + PO-9 principal/shared secret accepted (previous signed health 401 = mismatch) |
| Selected strategy IDs (1–3+) | _[pending owner selection from 27 READY strategies]_ |
| `externalStrategyId` (`SF-STRAT-<id>` accepted; ≤128 safe chars) | _[pending E3]_ |
| `ownerSubLogin` (`^K[0-9]{2}-[0-9]{2}$`) | _[pending E3]_ |
| `sourceId` / `sourceType` | _[pending E3/E4: source must be ACTIVE and owned by same Sub Login with active strategy-source binding; Aalap CONFIG_ONLY, Stock Options/Spread Watch/Delta Screener BLOCKED_OWNER, or approved labelled test source]_ |
| `canonicalStrategyId` (`STR-…-Kxx-yy`) after S6 push | _[pending E1/E6 PAPER run — S6 push only registers `REGISTERED_INACTIVE`]_ |
| PAPER lifecycle activation (Kuber four-eyes) | _[pending Kuber operator — canonical strategy must be ACTIVE; SF never activates]_ |
| Kuber PAPER prerequisites (Customer ownership, exactly one ACTIVE execution-eligible broker account, Rulebook/PAPER policy) | _[pending E5/E8 owner/operator confirmation; Kuber validates and has no direct fallback]_ |
| Kuber identity/Vega PAPER mapping (E8) | _[pending operator confirmation: Customer, Sub Login, broker account, Rulebook, Vega StrategySet]_ |
| Written PAPER sign-off reference | _[pending programme/Kuber owner; E6 incl. `definitionSha256` scope confirmation]_ |
| Callback secret/key + network allowlist (E7) | _[pending owner; dedicated `RouteA:CallbackSecret`/`ROUTE_A_RETURN_CALLBACK_SECRET` preferred, shared `ServiceAuth:Secret`/`KUBER_ALPHA_SERVICE_SECRET` PAPER fallback acceptable via sealed channel]_ |
| Instrument token convention | Numeric positive Int64 token only (exchange/Surya token, e.g. `58626`); non-numeric provider tokens are rejected/held (`INVALID_SIGNAL_TOKEN` / source-intake hold) |

---

## 3. Test scope matrix (PAPER)

For each selected strategy record explicit expected outcomes per case. **Expected outcomes are owner inputs (E5); SF has not invented them.**

| # | Case | Input | Expected (to be filled by owner) | Evidence to capture |
|---|---|---|---|---|
| T1 | Canonical S6 push | Approved+mapped strategy | ACCEPTED / PENDING (owner-defined), `STR-...` mapping, status `REGISTERED_INACTIVE` or PAPER lifecycle status | Redacted push request/ACK, mapping row, status refresh/reconcile output |
| T2 | Source ENTRY event | Signed provider webhook/poll (or approved labelled PAPER test source) | Source event EMITTED; `RouteASignalOutbox` row created | Source event row, payload redacted, `sourceId`/`eventKey`/`signalId`/`correlationId` |
| T3 | Signal accepted by Main Kuber Alpha | Dispatch `POST /api/route-a/signals/process` with numeric token; 202 ACCEPTED/200 replay is acceptance (no `SIGNAL_ACCEPTED` callback required) | 202/200 accepted/pending; `routeARequestId` stored; status `ACCEPTED`/`PENDING_MAIN` | Signed request/ACK (redacted), outbox row |
| T4 | Rulebook/Risk PASS → Vega PAPER | Main/Middleware/Vega path (external) | Owner-defined PAPER order/fill/position outcome; SF sees read-only return events (`ORDER_*` subset + status query) | Main/Middleware/Vega PAPER IDs, return events APPLIED, feedback fields |
| T5 | Rulebook/Risk REJECT | Signal that fails rulebook/risk (owner-defined) | SF records rejection reason read-only (`SIGNAL_REJECTED` and/or 422 reject); no retry storm; no execution | Main reject code/message, return `SIGNAL_REJECTED`/error, outbox `REJECTED` |
| T6 | Exit / square-off | Source EXIT/SQUARE_OFF (or approved PAPER exit path) | Signal EXIT accepted; Main/Middleware/Vega PAPER exit outcome; return events applied read-only | Exit signal, callback events, feedback snapshot |
| T7 | Reconciliation | Signed `GET status` for accepted/pending signals; unknown returns 404 `SIGNAL_NOT_FOUND` | Clean match; no duplicate signals/orders; 404 on accepted/pending flags mismatch without overwriting local status | Reconcile checked/found/notFound/mismatches/errors |
| T8 | Unapproved/unmapped/inactive strategy | Producer request for ineligible strategy | Blocked with explicit reason; no outbox/HTTP to Main | API response error code, source event HELD reason if source path |
| T9 | Invalid owner/source mapping, non-numeric token, strict PAPER prerequisite mismatch | Mismatched owner/source/version, non-numeric token, missing Customer/broker/Rulebook/canonical ACTIVE/source binding as applicable | SF blocks/held with explicit reason (`INVALID_SIGNAL_TOKEN`, eligibility codes); Kuber may reject 403/422 if prerequisites unsatisfied; no signal/order | Error code/reason, no outbox/HTTP (or Kuber rejection evidence) |
| T10 | Idempotency conflict/replay | Duplicate provider event/same signalId/key | Duplicate/replay handled idempotently; one logical signal; Kuber 200 replay / 409 conflict mapped | Outbox/source event rows, responses |
| T11 | Timeout/503/504 failure | Simulated Main/Middleware timeout/503/504 in PAPER scope | SF `UNKNOWN` → signed status query (404 `SIGNAL_NOT_FOUND` → requeue same key/payload); `UNKNOWN_RECONCILIATION_REQUIRED` via status/reconcile; no direct fallback; retry per outcome | Outbox status history, status query, no duplicate POST |
| T12 | Callback failure modes | Duplicate eventId, nonce replay, stale sequence, gap, unknown signal/mismatch, invalid signature (using current `SIGNAL_REJECTED`/`ORDER_*` subset) | 200 duplicate/stale/gap/dead-letter as designed; 401 replay/invalid; nothing corrupted | `RouteAReturnEvent` rows/acks/statuses |
| T13 | UI check | Open `/readiness`, `/external-sources` PAPER runtime | Route A operator panel (admin/trader mapping + flag-gated S6 push/reconcile) and status panel/column/card show PAPER state; no strategy activation/order/execution controls; no secret leak | Screenshot/notes; audit log for mapping/push actions; no activation/order controls |

---

## 4. Required external inputs for this plan (blocking)

- **E1** PAPER S6 enablement (`StrategyFactory:PushEnabled=true`), PO-9 service principal/secret matching Gateway (code exists default OFF; prior signed health 401 = mismatch), test owner/source IDs.
- **E2** Main Kuber Alpha Route A RC1 endpoints deployed/active in PAPER + PAPER base URL/TLS (code implemented `Ka2RouteAController`/`Ka2RouteASignalService`, not yet deployed/restarted).
- **E3** Owner/source/externalStrategyId mapping rules (`SF-STRAT-*` accepted; source ACTIVE same-owner bound) and selected strategy mapping.
- **E4** Real source credentials/contracts, or explicit owner approval to use labelled PAPER test source for pipeline validation only (does not close SF-01); Aalap CONFIG_ONLY; others BLOCKED_OWNER.
- **E5** PAPER strategy selection + expected Rulebook/Risk/Vega outcomes + source event examples; strict Kuber prerequisites (Customer, canonical STR ACTIVE via four-eyes, S6 external map, source binding, exactly one ACTIVE broker account, Rulebook/PAPER policy).
- **E6** Formal RC1 acceptance/`PAPER_APPROVED` + contract confirmations (`CONTRACT_V1_RC1_RESPONSE.md` Q-01…Q-21; `CONTRACT_V1_GAPS.md`), including `definitionSha256` scope.
- **E7** Callback secret/key choice (dedicated preferred; shared PAPER fallback allowed) + callback URL/network allowlist/TLS + reconciliation expectations.
- **E8** Kuber identity/Vega explicit operator mapping confirmation for PAPER.

Current status tracker: `docs/route-a/CONTRACT_V1_GAPS.md`. None of these is complete as of 01 Jan 2027; all Route A flags remain OFF.

---

## 5. Execution roles and evidence

| Role | Responsibility |
|---|---|
| Programme owner | Written PAPER sign-off; scope/selection approval; final report sign-off request |
| Kuber Alpha owner/operator | E1/E2/E6/E8; PAPER S6/Route A deployment; PAPER lifecycle approvals; PAPER runtime monitoring |
| Source owner (Aalap/Stock Options/Spread Watch/Delta Screener) | E4 credentials/contracts/handshake; sample event fields/execution defaults |
| Middleware/Rulebook/Risk/Vega PAPER operator | T4/T5/T6 outcomes and evidence IDs; confirm no live path |
| Strategy Factory operator | Enable PAPER-only config after sign-off; execute SF endpoints/drills; capture redacted evidence; rollback flags OFF after run |

Evidence files to add under `docs/route-a/evidence/` after a real PAPER run: PAPER run metadata, selection/mapping, redacted request/response samples, correlation chain, return-event/reconcile outputs, failure-drill results, secret/evidence scan, no-live/no-production confirmation, finding status updates per `PAPER_E2E_RUNBOOK.md` §5.

---

## 6. Exit criteria (Sprint 8)

- Positive path T1–T7 executed in PAPER with captured evidence and expected outcomes confirmed.
- Failure drills T8–T12 executed/observed with expected fail-closed behavior.
- No secret leakage; no live/production changes; Gate 4 NOT SIGNED; no activation/orders by SF.
- Findings updated only against closure criteria (SF-01 requires real source connector evidence; test source alone insufficient).
- Completion report updated honestly (PASS/PARTIAL/FAIL per finding).

**Current status:** Plan drafted; selection/expected outcomes/inputs **pending**; no PAPER execution performed.
