# Plan vs Actual Audit — Partial / Pending Items & Bug Fixes (02 Jan 2027)

**Scope:** Strategy Factory repository at branch `feature/route-a-alignment` after the 01 Jan 2027 audit, Route A completion pass and 02 Jan readiness feature (Phases 0–5). This pass audits documented partial/pending/bug registers against the actual code, fixes every internal code-actionable item one by one with tests, and records remaining items honestly as external/contract/owner-dependent.

**Mode:** Code/tests/docs only. No schema/migration, no Route A flag enablement, no PAPER/live validation, no strategy activation, no order, no external call, no Kuber Alpha/Vega edit, no deployment. Gate 4 remains **NOT SIGNED**.

---

## 1. Sources audited

| Source | Outcome |
|---|---|
| `docs/audits/STRATEGY_BUILDER_MANUAL_AI_AUDIT_2027-01-01.md` §4 residual suggestions | Manual builder and AI builder residual items; code-fixable ones fixed below |
| `docs/route-a/STRATEGY_FACTORY_FINAL_INTEGRATION_READINESS_REPORT.md` optional future improvements | Periodic S6 `ACK_PENDING` remote reconciliation fixed below; provider parsers remain external |
| `docs/route-a/CANONICAL_STRATEGY_COMPATIBILITY_MATRIX.md` partial capability rows | `FIXED_PRICE` dynamic strike export fixed below; remaining capabilities require Kuber/Middleware/Vega runtime or signed contract change |
| `docs/route-a/GAPS` / `CONTRACT_V1_GAPS.md` / `GATED_HANDOFF_PACK_E1_E8.md` | E1–E8 and findings remain external/PAPER-sign-off gated; unchanged |
| `docs/READINESS_PLAN_VS_ACTUAL_AUDIT_2026-12-31.md` / `docs/READINESS_IMPROVEMENT_SPRINT_PLAN_2026-12-31.md` | Remaining items are live market-open approvals, risk-budget domain decisions and external credentials; no code pending |
| `docs/PLAN_VS_ACTUAL_PARTIAL_PENDING_BUGS_2026-12-22.md` / `ALL_PENDING_ITEMS_COMPLETION_2026-12-22.md` | Previously closed or external; no new code defect found |
| `docs/STRATEGY_QUALITY_SAFETY_PLAN_VS_ACTUAL_AUDIT_2026-12-20.md` / `QUALITY_FRAMEWORK_R01_R08_CLOSEOUT_2026-12-31.md` | R-01..R-08 closed/external; paging destination remains operator setting |
| `docs/technical-audit-2027/08_PHASE_D_PLAN_VS_ACTUAL_AUDIT.md` / `09_PHASE_E_RECOMMENDED_ACTIONS_CLOSURE.md` | P0-02/P0-03 remain BLOCKED_EXTERNAL; internal P2/P3 fixes are present in the working tree (preserved, not modified/staged by this pass) |
| `docs/AUDIT_FIXES_2026-12-31.md` §3 residual suggestions | #1–#7/#9 addressed earlier; #8 role clarity addressed by P2-03 in working tree; #10 ops hardening checklist external |
| `docs/audits/AI_STRATEGY_BUILDER_AUDIT_SELL_ATM_CE_EXPIRY_2026-12-31.md` remediation §8 | Existing fixes verified; assumption-vs-config warning added below to close AI-AUD-05 consistency gap |
| Live working tree / tests | Baseline dirty working-tree changes from concurrent prior workstreams preserved untouched |

---

## 2. Partial / pending bugs found and fixed one by one

### Manual Strategy Builder

| ID | Finding (plan vs actual) | Fix applied | Verification |
|---|---|---|---|
| **MB-R1** | Adjustment triggers were still edited as raw JSON (`JsonObjectEditor`) despite the existing visual `RuleGroupEditor` used by entry/hedge/risk rules; partial parity with the audit residual "visual adjustment trigger editor". | `adjustments-step.tsx` now renders the shared visual `RuleGroupEditor` by default for trigger rules, writes the same group object to both `trigger` and `conditions`, normalizes legacy/partial trigger shapes, and offers an explicit **Advanced JSON** toggle for raw JSON editing/validation. | `builder-components.test.tsx` updated trigger sync test + new visual rule-group add-rule test; 57 tests pass. |
| **MB-R2** | Per-leg advanced strike parameters (`delta`, `premium`, `probability`, `fixedPrice`, `targetCredit`, `expectedMove`, `aiEnabled`) and per-leg exit `exitPercentage`/`timeExit` were only editable in Leg Builder, not in Step 4/8 context. | `strike-step.tsx` per-leg row now shows inline inputs for the active strike method; `exit-step.tsx` per-leg row adds inline exit-percentage (TARGET_PERCENT/PARTIAL) and time-exit minutes (TIME) inputs using decimal-safe parsing. | New `builder-components.test.tsx` tests for inline delta, exit percentage and time exit; tsc clean. |
| **MB-R3** | Context panel badge always showed **Saved** whenever a saved strategy existed, even after local edits; inconsistent with the action bar dirty indicator. | `strategy-store` now persists a `savedSnapshot` JSON snapshot with `setSavedSnapshot`; `builder/page.tsx` updates it on reset/load/save; `BuilderContextPanel` compares current strategy against it and shows **Unsaved changes** (warning badge) plus summary detail "Unsaved changes — server copy is older". | New `builder-readiness-panel.test.tsx` dirty-badge test; `strategy-store.test.ts` snapshot test; `builder-new-strategy.test.tsx` still passes. |
| **MB-R4** | After first create, local `strategy.id` remained the transient client UUID while `savedStrategyId` was the server id, so local artifacts/links could carry a wrong id. | `setSavedId` now also synchronizes `strategy.id` to the server id; save snapshot is taken after id/package metadata updates. | `strategy-store.test.ts` new assertion `strategy.id === savedStrategyId`; builder save tests pass. |
| **MB-R5** | Manual rule-template mirroring was best-effort only; a transient failure lost the mirror update until the next manual save. | `manual-rule-template.ts` adds a durable localStorage retry queue (`queueManualRuleTemplateSync`, `getPendingManualRuleTemplateSyncs`, `drainPendingManualRuleTemplateSyncs`); builder queues a failed mirror and drains queued entries on mount/after saves with honest toasts. | `manual-rule-template.test.ts` new queue/drain/retry-failure tests (12 tests); tsc clean. |
| **MB-R6** | Save draft vs validate-all residual from the 01 Jan audit. | Already implemented in the working tree (`validateAllSteps`, Save draft forces DRAFT, Finish & Save blocks incomplete strategies) and verified by existing tests; preserved untouched (not re-authored here). | `builder-new-strategy.test.tsx` 5/5 incl. P2-02 cases. |

### AI Strategy Builder

| ID | Finding (plan vs actual) | Fix applied | Verification |
|---|---|---|---|
| **AI-R1** | Assumptions could claim entry rules not present in `entryConditions` without a deterministic warning (AI-AUD-05 consistency residual). | `ai-validation.ts` adds canonical assumption rule-language/field extraction and emits `ASSUMPTION_RULE_NOT_IN_CONFIG` warning when an assumption mentions canonical fields absent from `entryConditions` (field-reference values included); generic non-rule assumptions are ignored; `AI_CANONICAL_RULE_FIELDS` included in message. | New `ai-strategy-remediation.spec.ts` tests for mismatched/matched/generic assumptions (14 tests). |
| **AI-R2** | Missing exit rule and defaulted quantity were warnings only; approval could proceed without explicit operator confirmation. | `ai-validation.ts` emits `QUANTITY_DEFAULTED` when config warns default 1 lot; `submitApproval` (APPROVED only) now requires `acknowledgeWarnings: true` when `EXIT_RULE_MISSING`, `QUANTITY_DEFAULTED` or `ASSUMPTION_RULE_NOT_IN_CONFIG` are present, failing with `AI_APPROVAL_WARNINGS_UNACKNOWLEDGED` and the warning list; `AiApprovalDto` validates boolean; frontend preview shows an acknowledgement checkbox for those codes, disables approval until checked, and sends the flag; API client DTO extended. | New frontend `ai-builder-approval-warnings.test.tsx` (3 tests); backend unit/remediation 14 tests; integration test approval calls updated with acknowledgement; tsc clean. |
| **AI-R3** | Removing an attachment deleted the DB row but UI did not explain that extracted text already sent in chat history remains; no attachment count/size usage shown. | `chat-thread.tsx` shows attachment count + total stored KB and the retention/removal semantics; remove button title clarified; `ai-builder/page.tsx` toast clarifies stored record removal vs chat history; `help-page-details.ts` AI article documents attachment retention/size usage; attachment test asserts usage + notice. | `ai-builder-attachments.test.tsx` passes; help coverage 16/16; tsc clean. |
| **AI-R4** | AI-saved DRAFT strategies had no persisted `riskPolicy`/`adjustmentPlan`, leaving builder/Kuber readiness steps requiring manual reconstruction; operators also were not told governance remains pending. | `ai-config-builder.ts` derives a valid D-U11 `riskPolicy` (stop loss enabled only when positive AI stop/trailing configured; adjustment disabled) and a default disabled Kavach `adjustmentPlan` aligned to underlying/expiry; `saveStrategyLocked` persists both; preview saved card explains derived policy/plan and that Master Risk Governance must still be completed before activation/readiness. | New remediation test validates payload shape and `validateAdjustmentPlan` pass; integration assertions updated; tsc clean. |
| **AI-R5** | LLM output variability (non-deterministic model) remains inherent. | No fabricated determinism claimed: existing deterministic local fallback merge + canonical vocabulary validation + new assumption/quantity/exit warning checks and human approval gate remain the controls. Documented boundary. | Existing AI tests pass (22 unit + 14 remediation + 3 attachment). |

### Route A / Canonical export

| ID | Finding (plan vs actual) | Fix applied | Verification |
|---|---|---|---|
| **RA-R1** | Optional future improvement: S6 canonical push `ACK_PENDING` rows required manual remote status reconciliation; no automatic periodic reconciliation. | `RouteACanonicalPushService` now runs a second interval (`reconcileIntervalMs`) calling `reconcileAckPending()`: reads signed S6 status (never resends push), marks `ACK_PENDING → SENT` (`ACK_ACCEPTED`, reason `RECONCILED_REMOTE_STATUS`, canonical id/configVersion) only when remote response is `found:true` with a valid canonical id; not-found/errors leave the row `ACK_PENDING` and record error; timer only starts when canonical push flag is enabled and skips under VITEST/test; cleared on destroy. | New `route-a-canonical-push.spec.ts` test for found → SENT and not-found → pending (25 tests pass). |
| **RA-R2** | Canonical compatibility matrix partial gap: `FIXED_PRICE` legs carried `fixedPrice` but exporter always set `strikePrice: null`, so even explicit fixed-strike strategies failed Kuber static compatibility. | `canonical-strategy.ts` exports `strikePrice` from explicit positive `strikePrice` input or `FIXED_PRICE` leg `fixedPrice` (finite > 0); missing/invalid still fail closed to `null`; compatibility matrix doc updated (`FIXED_PRICE` PASS producer/static; other advanced dynamic methods remain partial). | `canonical-strategy-matrix.spec.ts` updated (13/13), canonical/kuber-compat suite 68 tests pass. |

---

## 3. Remaining partial/pending items (external / contract / governance — not code-fixable here)

| Item | Status / owner |
|---|---|
| **E1–E8** (PAPER S6 push/PO-9 secret, PAPER Route A deploy/base URL/flags, strategy/owner/source selection, real source-owner contracts/credentials, PAPER prerequisites, RC1 `PAPER_APPROVED`/`definitionSha256` scope, callback secret/allowlist/reconcile expectations, PAPER identity/Vega mapping) | PENDING/BLOCKED_OWNER external; flags OFF; preflight fail-closed; see `docs/route-a/CONTRACT_V1_GAPS.md`, `GATED_HANDOFF_PACK_E1_E8.md` |
| Findings SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL | Unchanged; no finding closed on unit tests; need real PAPER/source evidence |
| Gate 4 + Kuber `Gate4Status: SIGNED_ATTESTATION` discrepancy | SF keeps NOT SIGNED; owner/programme signed-artifact reconciliation required |
| Canonical capability gaps remaining | Dynamic strikes other than `FIXED_PRICE`/relative `ATM/ITM/OTM` (DELTA/PREMIUM/EXPECTED_MOVE/PROBABILITY/TARGET_CREDIT need explicit strike or Kuber runtime); calendar/diagonal expiry resolution runtime; adjustment action catalog (10 SF actions vs 4 Kuber static); parallel/customer runtime isolation — Kuber/Middleware/Vega capability or signed contract change required |
| **P0-02 / P0-03** | Ka2/B-1 identity mapping and Vega PAPER read-only probe/restore remain BLOCKED_EXTERNAL (owner inputs/credentials/approval) |
| Live readiness approvals | Requires fresh market-open tick + authorized distinct role holders (`governance:approvals`); not fabricated |
| Risk-budget decisions for 23 strategies | Domain/backtest decision; advisory evidence only, no policy mutation |
| External credentials/paging destination/production vault+TLS+firewall | Operator/owner external prerequisites; paging delivery hook exists, destination unset |
| Master Risk Governance on AI-saved strategies | Seven owner/governance fields cannot be invented; derived riskPolicy/adjustmentPlan saved, UI/help instructs completion before activation |
| LLM output variability | Inherent model behavior; deterministic safety-net merge + canonical validation + warnings + human acknowledgement gate |

---

## 4. Verification (02 Jan 2027)

| Check | Result |
|---|---|
| Backend `tsc --noEmit --incremental false` | **exit 0** |
| Backend build (`node node_modules/typescript/bin/tsc`) | **exit 0** |
| Backend full unit suite (`node node_modules/vitest/vitest.mjs run --maxWorkers=1 --testTimeout=60000`) | **76 files passed / 13 skipped (89); 833 passed / 66 skipped (899)** — exit 0 |
| Backend targeted (AI remediation/unit/attachment + Route A canonical push) | **4 files / 64 tests passed** |
| Backend targeted (canonical matrix + canonical strategy + kuber compat + canonical push) | **4 files / 68 tests passed** |
| Frontend `tsc --noEmit` | **exit 0** |
| Frontend full suite (`node node_modules/vitest/vitest.mjs run --maxWorkers=2 --testTimeout=120000`) | **61 files / 560 tests passed** — exit 0 |
| Frontend targeted (builder components/readiness/store/manual template/AI attachments/approval warnings/AI API/help/validation/builder new) | **10 files / 150 tests passed** |
| Frontend help + UI/UX guard tests | **2 files / 28 tests passed** |
| `route-a:paper-preflight` | **exit 1**, `readyForPaperE2E:false`, **5 blockers / 1 warning** (unchanged fail-closed; flags OFF; contract TBD) |
| Safety | No schema/migration, no flag/secret change, no activation/orders/DB/external calls; Gate 4 **NOT SIGNED** |

*Note: one parallel full backend run alongside the concurrent frontend suite hit a Vitest transient "Worker exited unexpectedly" after reporting all tests passed; the clean full rerun above exited 0.*

---

## 5. Files changed in this pass

- Manual builder: `frontend/src/stores/strategy-store.ts`, `frontend/src/app/builder/page.tsx`, `frontend/src/lib/builder-summary.ts`, `frontend/src/components/builder/builder-context-panel.tsx`, `frontend/src/components/builder/steps/{adjustments-step,strike-step,exit-step}.tsx`, `frontend/src/lib/manual-rule-template.ts`.
- AI builder: `backend/src/modules/ai-strategy/{ai-validation.ts,ai-config-builder.ts,ai-strategy.service.ts,dto/ai-strategy.dto.ts}`, `frontend/src/api/ai-strategy.ts`, `frontend/src/components/ai-builder/{preview-panel,chat-thread}.tsx`, `frontend/src/app/ai-builder/page.tsx`, `frontend/src/data/help-page-details.ts`.
- Route A / canonical: `backend/src/modules/route-a/route-a-canonical-push.service.ts`, `backend/src/common/canonical-strategy/canonical-strategy.ts`, `docs/route-a/CANONICAL_STRATEGY_COMPATIBILITY_MATRIX.md`.
- Tests: `frontend/src/__tests__/{builder-components,builder-readiness-panel,strategy-store,manual-rule-template,ai-builder-attachments}.test.*`, new `frontend/src/__tests__/ai-builder-approval-warnings.test.tsx`, `backend/src/__tests__/{ai-strategy-remediation.spec.ts,ai-strategy.integration.spec.ts,route-a-canonical-push.spec.ts,canonical-strategy-matrix.spec.ts}`.
- Pre-existing concurrent working-tree changes (e.g. `help-content.ts`, `roles.guard.ts`, P2-01 canonical imports, P2/P3 docs) were preserved untouched and not staged into this pass.

---

## 6. Safety statement

All Route A flags remain **OFF**; no PAPER/live validation, activation, order, broker/execution path, schema migration, secret or external configuration change. No fake connectors, trade evidence, approvals or runtime claims; Strategy Factory remains authoring/publication only and Kuber Alpha remains execution/activation authority. Gate 4 remains **NOT SIGNED** and live trading is not authorised.
