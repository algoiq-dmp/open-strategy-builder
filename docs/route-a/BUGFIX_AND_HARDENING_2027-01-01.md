# Strategy Factory Route A — Pending/Partial Hardening & Bug-Fix Pass (01 Jan 2027)

**Scope:** Internal, code-actionable Route A bugs/gaps only (no flags enabled, no PAPER/live calls, no DB mutations, no Kuber Alpha/Vega edits, no finding closure). External E1–E8 blockers and PAPER E2E evidence remain pending.
**Mode:** PAPER-only; all Route A flags **OFF**; findings remain OPEN/PARTIAL; **Gate 4 NOT SIGNED**.

This pass closed the remaining internal code-level issues identified in the post-response audit and aligned local validation/handling more closely with Main Kuber Alpha `Ka2RouteASignalService`.

## 1. Fixes delivered

| # | Area | Bug / gap | Fix |
|---|---|---|---|
| 1 | Signal contract — Kuber validation alignment | SF accepted idempotency keys/externalStrategyId/sourceId with unsafe chars, loose canonical IDs (`STR-...`), decimal/oversized quantities, and LIMIT/SL signals without required price/triggerPrice; Kuber rejects these with `400 INVALID_SIGNAL_REQUEST` | `route-a-signal.contract.ts` now enforces Kuber patterns: idempotency `^[A-Za-z0-9._:@\|-]{1,160}$`, externalStrategyId `^[A-Za-z0-9._:-]{1,128}$`, sourceId `^[A-Za-z0-9._:-]{1,128}$`, canonical `^STR-[A-Z0-9]{6}-K[0-9]{2}-[0-9]{2}$`, positive integer quantity <= 2147483647; LIMIT/SL require `price > 0`, SL/SL-M require `triggerPrice > 0` (`SIGNAL_PRICE_REQUIRED` / `SIGNAL_TRIGGER_PRICE_REQUIRED`) |
| 2 | Source intake order fields | Provider envelope builder only checked token/token length and did not enforce numeric token/order price/trigger rules; provider `triggerPrice` was not forwarded | `buildRouteASignalFromEnvelope` normalizes/holds non-numeric tokens, holds LIMIT/SL without price and SL/SL-M without triggerPrice; `ProviderSignalLeg`/HTTP+Aalap adapters now forward `triggerPrice` when provider supplies it (never invented); held source-event message now includes producer validation details |
| 3 | Signal dispatch — remote status mapping | Kuber `GetStatusAsync` returns `FILLED`, `PARTIALLY_FILLED`, `CANCELLED`, `RECEIVED`, `VALIDATED`, `UNKNOWN_RECONCILIATION_REQUIRED`; SF parser recognized only ACCEPTED/PENDING/REJECTED/DENIED/FAILED, so accepted/progressed signals could be treated as invalid/retried | `parseRemoteSignalStatus` maps FILLED/PARTIALLY_FILLED/CANCELLED -> local `ACCEPTED` (rawStatus preserved), RECEIVED/VALIDATED -> `PENDING_MAIN`, UNKNOWN_RECONCILIATION_REQUIRED -> terminal `REJECTED` with Kuber reason; ACK handling preserves existing `routeARequestId` when ACK omits it |
| 4 | Return callback auth | When a dedicated callback secret was configured, SF still accepted the shared service secret as an alternative signature | Dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` now takes precedence exclusively; shared service secret fallback is accepted only when no dedicated secret is configured |
| 5 | Return sequence GAP poison | A stored `GAP` event was included in the previous-sequence watermark, so a delayed missing lower sequence was wrongly marked `STALE` and the gap could never be recovered | Only `APPLIED` events advance the sequence watermark; delayed lower sequence now applies, and a retried gap event with a fresh `eventId` applies once the missing sequence is present |
| 6 | Canonical push fail-closed retry | `retryOutbox` mutated a row even when `ROUTE_A_CANONICAL_PUSH_ENABLED=false` (other action endpoints fail closed) | `retryOutbox` now calls `requireEnabled()` and returns 503 `ROUTE_A_CANONICAL_PUSH_DISABLED` before any lookup/mutation |
| 7 | Canonical push status accuracy | `getStatus` computed outbox status summary and reconciliation candidates from the truncated recent row list (limit 25/100), undercounting with real data | Outbox summary uses `groupBy` (rows fallback for fakes); reconciliation candidates use DB `count` queries (rows fallback); summary now includes `total`; ACK_PENDING stores `sentAt`/`idempotentReplay` |
| 8 | Source owner mismatch | Eligibility did not check source binding `settings.routeA.ownerSubLogin` against the mapped owner | Eligibility now blocks with `ROUTE_A_SOURCE_OWNER_MISMATCH` when a bound source has a different owner; legacy/no-owner rows remain allowed only when consistent |
| 9 | Callback path override | Config allowed `ROUTE_A_CALLBACK_PATH` override but controller route and signature verification use the frozen path, creating a silent mismatch | Startup/health validation rejects non-frozen callback path (`ROUTE_A_CALLBACK_PATH_FROZEN`) |
| 10 | Read-only UI text/summary | Status panel blocker text was stale post Kuber response; canonical total used truncated outbox row list | Blockers text updated to current Kuber code-implemented/PAPER-pending status; canonical total uses summary.total fallback to outbox length |
| 11 | Deployment/mapping UI completion | Route A mapping and S6 canonical push operations were backend-only (raw API calls required) | Added admin/trader **Route A mapping & canonical deployment** operator panel on `/readiness`: mapping save (audited) + flag-gated S6 enqueue/process/retry/refresh/reconcile; architecture guard updated to allow only `/route-a/...` config/deployment API paths while still forbidding order/execution/Vega/broker controls; status panel remains read-only |

### Incidental frontend compile/test fixes (concurrent working-tree edits)
- Fixed missing comma in `frontend/src/app/strategy-factory/page.tsx` that broke `tsc --noEmit` (concurrent edit; no content change).
- Approval-centre toast expectations were updated by concurrent edit; targeted approval-centre test now passes (4/4).

## 2. Verification (this pass)

| Check | Result |
|---|---|
| Route A targeted 7 spec files | **98/98 passed** (canonical push 22, source intake 15, signal dispatch 16, signal producer 18, return flow 13, security/arch guard 11, contract matrix 3) |
| Backend full suite | **73 files passed / 13 skipped (86); 805 passed / 66 skipped (871)**, exit 0 (includes concurrent new tests; no failures) |
| Backend `tsc --noEmit` | exit 0 |
| Frontend `tsc --noEmit` | exit 0 |
| Frontend Route A tests / operator panel / help coverage | **27/27 passed** (route-a 8, operator 3, help-coverage 16); full frontend **56 files / 506 passed** |
| `route-a:paper-preflight` | exit 1; `readyForPaperE2E:false`; 5 blockers + 1 shared-callback-secret warning (unchanged fail-closed) |
| Review follow-up (raw status tests) | `route-a-signal-dispatch.spec.ts` + `route-a-canonical-push.spec.ts`: **38/38 passed**; frontend `route-a.test.tsx`: **8/8 passed**; backend + frontend `tsc --noEmit`: exit 0 |

## 3. What remains (external only)

- E1–E8 remain pending/blocked as tracked in `CONTRACT_V1_GAPS.md` (PAPER S6 push/PO-9, PAPER Route A deploy/base URL, owner/source/strategy selection + strict Kuber prerequisites, source-owner contracts, RC1 `PAPER_APPROVED` sign-off, callback secret/allowlist, PAPER identity/Vega mapping).
- No finding is closed on unit/contract tests: SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL.
- Gate 4 remains **NOT SIGNED**; no activation/orders/live calls; flags OFF; contract status `TBD`.
