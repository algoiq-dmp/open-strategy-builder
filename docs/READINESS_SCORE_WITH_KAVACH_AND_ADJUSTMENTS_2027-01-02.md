# Strategy Builder Readiness Score with Kavach Parameters & Adjustment Trades — Phase 0 Spec Freeze

**Date:** 02 Jan 2027
**Status:** **PHASES 0–4 IMPLEMENTED — PHASE 5 CLOSEOUT**
**Feature:** Additive Strategy Builder readiness score (0–100) covering core configuration, Kavach parameters, adjustment plan/actions and read-only adjustment-trade evidence.
**Implementation commits:** `278bc52` (Phase 0), `a7b7491` (Phase 1), `e778562` (Phase 2), `c15a94f` (Phase 3), `fbb855a` (Phase 4), plus Phase 5 docs/help/evidence closeout.
**Completion report:** `docs/READINESS_SCORE_COMPLETION_REPORT_2027-01-02.md`; **evidence:** `docs/readiness-score-evidence-2027-01-02.json`.
**Scope note:** Phase 0 changed documentation + shared vectors only; Phases 1–4 implement the pure engine, Builder UI, backend mirror/metrics/alerts and readiness/dashboard/strategy-details UI. Advisory only; no schema/config/flag/activation/order/external-call change in the metrics/overview loops; no deployment.
**Guardrails:** advisory only; never approves/activates a strategy or places orders; all Route A flags remain OFF; Gate 4 remains **NOT SIGNED**; no PAPER/live validation; no fabricated adjustment-trade evidence; Kuber Alpha owns execution and adjustment trades.

---

## 1. Approved decisions

| ID | Decision |
|---|---|
| **D-R01** | **Two-score additive model.** The existing Kuber Alpha handoff readiness score (`tests 35 + health 20 + safety 15 + sync 20 + link 10 = 100`, caps/bands unchanged) stays intact. A new **Strategy Builder readiness score (0–100)** is added for configuration + Kavach + adjustments + adjustment-trade evidence. |
| **D-R02** | **Builder score weights:** Core structure **20**, Entry/exit/risk **20**, Kavach parameters **25**, Adjustment plan/actions **20**, Adjustment-trade evidence **15** = **100**. |
| **D-R03** | **Runtime adjustment-trade evidence** uses the existing read-only SF proxy `GET /api/strategies/:id/kavach-adjustment-status` → Kuber Alpha `GET /api/v1/kavach/adjustment-status` (`available`, `binding(s)`, `configs`, `alerts`, `executions`). No new execution/order path; no direct Kuber DB access. |
| **D-R04** | **Fail-closed caps:** emergency stop 20; invalid Kavach plan 40; blocked tests 40; adjustment config incomplete 50; open critical bugs 50; runtime evidence FAILED 60; test status unavailable 60; Kavach plan missing 70; runtime binding invalid 70; runtime evidence ATTENTION 75; runtime evidence UNAVAILABLE/NOT_EXERCISED 80. Lowest cap wins; equal caps use the priority order above. |
| **D-R05** | **Runtime evidence is never fabricated.** `available:false`/timeout/auth missing → `UNAVAILABLE`; zero executions → `NOT_EXERCISED`; neither awards runtime points and neither is labelled “ready” (cap 80, band at most `almost_ready`). |
| **D-R06** | **Shared parity contract.** Pure scoring consumes a normalized `BuilderReadinessFacts` object in both frontend and backend; shared fixture `docs/contract-parity/builder-readiness-vectors.json` is the conformance source of truth for both implementations. |
| **D-R07** | **No Kuber Alpha calls in Prometheus/metrics loops.** Backend overview/metrics mirror the local configuration components; runtime adjustment-trade evidence is fetched on demand via the existing read-only proxy (React Query cache/refresh or explicit detail request). |
| **D-R08** | **Bands reuse existing readiness bands:** ≥85 `ready` (“Ready for handoff”), ≥65 `almost_ready`, ≥40 `in_progress`, >0 `needs_work`, 0 `not_started`. Advisory only; labels remain handoff/configuration advisory, not execution authorisation. |
| **D-R09** | **Blocker codes** are stable machine-readable strings emitted in deterministic component order; UI maps them to actionable messages linking to Builder steps. |
| **D-R10** | **Phase sequencing:** Phase 1 pure frontend engine + vectors tests → Phase 2 Builder UI → Phase 3 backend mirror/overview/metrics → Phase 4 readiness/dashboard/strategy-details + runtime evidence UI → Phase 5 docs/help/evidence/verification. Deployment remains separately gated. |

---

## 2. Existing score preserved (handoff readiness)

Unchanged in `frontend/src/lib/strategy-readiness.ts` and `backend/src/modules/strategy-testing/readiness-summary.ts`:

| Component | Max |
|---|---:|
| Tests approved | 35 |
| Health | 20 |
| Safety (testing safety calibration) | 15 |
| Kuber Alpha sync | 20 |
| Import link | 10 |
| **Total** | **100** |

Existing caps/bands and `kuber_strategy_readiness_*` Prometheus metrics are not renamed or recalibrated by this feature.

---

## 3. New Strategy Builder readiness score (0–100)

Pure function: `computeBuilderReadinessScore(facts: BuilderReadinessFacts): BuilderReadinessResult`.

### 3.1 Components and exact sub-scores

#### Core structure — max 20
| Sub-check | Points |
|---|---:|
| Strategy name present (`hasName`) | 3 |
| Family selected (`hasFamily`) | 3 |
| Market/underlying present (`hasMarket`) | 4 |
| ≥1 enabled leg (`enabledLegCount > 0`) | 6 |
| All enabled legs valid basic fields (`allEnabledLegsValid && enabledLegCount > 0`) | 4 |

#### Entry / exit / risk — max 20
| Sub-check | Points |
|---|---:|
| Entry rules configured (`hasEntryRules`) | 4 |
| Exit rules configured (`hasExitRules`) | 4 |
| Stop loss configured (`hasStopLoss`: legacy stop OR riskPolicy stop) | 4 |
| Risk policy final stop (`hasRiskPolicyStop`: riskPolicy present + stopLoss.enabled + exitAllPositions) | 4 |
| Position/portfolio limit (`hasPositionOrPortfolioLimit`: maxCapital/maxMargin/maxPosition > 0) | 4 |

#### Kavach parameters — max 25
If `planPresent === false` → **0** (blocker `KAVACH_PLAN_MISSING`, cap 70).
If `planPresent === true && planValid === false` → **0** (blocker `KAVACH_PLAN_INVALID`, cap 40).
If plan present and valid:
| Sub-check | Points |
|---|---:|
| Plan present (valid) | 2 |
| Canonical plan validation valid (`planValid`) | 6 |
| Monitoring config valid: `intervalMs >= 100`, `dataSource === "TALKDELTA"`, session `start < end` | 4 |
| Identity valid: `underlying` matches strategy market, `version === "1.0"`, `configVersion >= 1`, `expiryType` in allowed set | 3 |
| Enabled stage has active trigger: `adjustmentRulesEnabled` requires `enabledStageCount > 0` AND `hasEnabledStageTrigger` (delta or price trigger enabled, or conditions rule group present) | 5 |
| Risk policy consistency (`validateAdjustmentPlan(plan, strategy, strategy.riskPolicy)` agrees; when `adjustmentRulesEnabled=true`, riskPolicy.adjustment must be enabled, permit every enabled stage template type, and have `maxAdjustmentCount >= 1`) | 5 |

#### Adjustment plan / actions — max 20
| Sub-check | Points |
|---|---:|
| Enabled stages present (`hasEnabledStages`) | 4 |
| All enabled stages have a trigger (`hasEnabledStages && allEnabledStagesHaveTrigger`) | 4 |
| Stage constraints/dependencies/recovery valid (`hasEnabledStages && stageConstraintsValid`) | 4 |
| Legacy `strategy.adjustments` valid (`legacyAdjustmentsValid`; true when array empty or all entries valid) | 4 |
| Adjustment policy limits configured (`adjustmentLimitsConfigured`: riskPolicy.adjustment.enabled with `maxAdjustmentCount >= 1` and `adjustmentLossThreshold > 0`) | 4 |

#### Adjustment-trade evidence (runtime, read-only) — max 15
| Sub-check | Points |
|---|---:|
| `evidenceStatus === "READY"` AND `bindingValid` | 5 |
| `evidenceStatus === "READY"` AND `bindingValid` AND `successfulExecutionCount >= 1` AND `failedExecutionCount === 0` AND `pendingExecutionCount === 0` AND `openFailedAlertCount === 0` | 10 |

Non-READY statuses award **0** runtime points.
`stoppedByStopLoss` is neutral/informational (stop-loss priority is risk-policy behaviour, not an adjustment success/failure).

### 3.2 Runtime evidence classifier (Kuber Alpha read-only payload → status)

| Status | Rule | Cap |
|---|---|---:|
| `UNAVAILABLE` | Proxy returns `available:false`, timeout, auth/config missing, invalid response | 80 (`CAP_RUNTIME_EVIDENCE_UNVERIFIED`) |
| `NOT_EXERCISED` | Available, binding valid/matching, zero `executions` entries and no pending alerts | 80 (`CAP_RUNTIME_EVIDENCE_UNVERIFIED`) |
| `FAILED` | Any execution execution-status in failure set, or open alert status in failure set | 60 (`CAP_RUNTIME_EVIDENCE_FAILED`) |
| `ATTENTION` | No failure but pending execution(s)/pending alert(s), or binding/config missing/stale for current strategy version | 75 (`CAP_RUNTIME_EVIDENCE_ATTENTION`) |
| `READY` | Available, binding/config matches current version, ≥1 successful execution, no failed/pending executions or failed/pending alerts | no runtime cap |

**Status sets (uppercase comparison):**
- Success execution statuses: `COMPLETED`, `SUCCESS`, `SUCCEEDED`, `EXECUTED`.
- Failure execution statuses: `FAILED`, `REJECTED`, `PARTIAL`, `PARTIAL_FILLED`, `CANCELLED`, `UNKNOWN`.
- Pending execution statuses: `PENDING`, `PROCESSING`, `EXECUTING`, `REQUESTED`, `SENT`, `ACCEPTED`.
- Neutral execution statuses: `STOPPED_BY_STOP_LOSS`, `SKIPPED`, `NOT_REQUIRED`.
- Failure alert statuses (from alert `processingStatus`/`status`): `FAILED`, `REJECTED`, `DEAD_LETTER`, `ERROR`.
- Pending alert statuses: `PENDING`, `PROCESSING`, `RECEIVED`, `ACCEPTED`, `SENT`.

`bindingValid` requires: an available binding for the current strategy version (binding `strategyVersion` must equal the supplied strategy version when provided) AND effective/sync status in the positive set `ACTIVE`/`SYNCED`/`READY`/`EFFECTIVE`/`ENABLED` (bad statuses `DISABLED`/`STOPPED_BY_STOP_LOSS`/`FAILED`/`REJECTED`/`INACTIVE`, unknown/missing status and any `binding.lastError` fail closed) AND a matching config row is not disabled/failed AND (when config hash is present in both places) plan/config hash matches; missing/stale binding is never assumed valid. Neutral-only executions (e.g. `STOPPED_BY_STOP_LOSS`) count no success and classify `ATTENTION`.

### 3.3 Caps (lowest wins; equal caps use listed priority)

| Priority | Condition | Cap | `capReasonCode` |
|---:|---|---:|---|
| 1 | `options.emergencyStopped` | 20 | `CAP_EMERGENCY_STOP` |
| 2 | `kavach.planPresent && !kavach.planValid` | 40 | `CAP_KAVACH_PLAN_INVALID` |
| 3 | `options.blockedTests` | 40 | `CAP_TESTS_BLOCKED` |
| 4 | `kavach.adjustmentRulesEnabled && (!adjustments.hasEnabledStages \|\| !adjustments.allEnabledStagesHaveTrigger)` | 50 | `CAP_ADJUSTMENT_CONFIG_INCOMPLETE` |
| 5 | `options.openCriticalBugs > 0` | 50 | `CAP_OPEN_CRITICAL_BUGS` |
| 6 | `runtime.evidenceStatus === "FAILED"` | 60 | `CAP_RUNTIME_EVIDENCE_FAILED` |
| 7 | `options.testStatusUnavailable` | 60 | `CAP_TEST_STATUS_UNAVAILABLE` |
| 8 | `!kavach.planPresent` | 70 | `CAP_KAVACH_PLAN_MISSING` |
| 9 | `runtime.evidenceStatus === "READY" && !runtime.bindingValid` | 70 | `CAP_RUNTIME_BINDING_INVALID` |
| 10 | `runtime.evidenceStatus === "ATTENTION"` | 75 | `CAP_RUNTIME_EVIDENCE_ATTENTION` |
| 11 | `runtime.evidenceStatus === "UNAVAILABLE" \|\| "NOT_EXERCISED"` | 80 | `CAP_RUNTIME_EVIDENCE_UNVERIFIED` |

`raw = sum(components)`; `score = round1(min(raw, cap))`; `capped = raw > cap`; `capReasonCode = capped ? winningCapCode : null`.

### 3.4 Bands

| Score | `scoreBand` | Label |
|---:|---|---|
| ≥85 | `ready` | Ready for handoff |
| ≥65 | `almost_ready` | Almost ready |
| ≥40 | `in_progress` | In progress |
| >0 | `needs_work` | Needs work |
| 0 | `not_started` | Not started |

### 3.5 Blocker codes (emitted in component order)

- Core: `CORE_NAME_MISSING`, `CORE_FAMILY_MISSING`, `CORE_MARKET_MISSING`, `CORE_LEGS_MISSING`, `CORE_LEGS_INVALID`
- Risk: `RISK_ENTRY_RULES_MISSING`, `RISK_EXIT_MISSING`, `RISK_STOP_LOSS_MISSING`, `RISK_POLICY_STOP_MISSING`, `RISK_LIMITS_MISSING`
- Kavach:
  - `!planPresent` → `KAVACH_PLAN_MISSING`
  - else `!planValid` → `KAVACH_PLAN_INVALID`
  - else: `KAVACH_MONITORING_INVALID` (if invalid), `KAVACH_IDENTITY_INVALID` (if invalid), `KAVACH_STAGE_TRIGGER_MISSING` (if `adjustmentRulesEnabled && (enabledStageCount <= 0 || !hasEnabledStageTrigger)`), `KAVACH_RISK_POLICY_MISMATCH` (if inconsistent), `KAVACH_RULES_DISABLED` (if `!adjustmentRulesEnabled`)
- Adjustments: `ADJUSTMENT_STAGES_MISSING` (if `adjustmentRulesEnabled && !hasEnabledStages`), `ADJUSTMENT_TRIGGER_MISSING` (if `hasEnabledStages && !allEnabledStagesHaveTrigger`), `ADJUSTMENT_CONSTRAINTS_INVALID` (if `hasEnabledStages && !stageConstraintsValid`), `ADJUSTMENT_LEGACY_INVALID` (if `!legacyAdjustmentsValid`), `ADJUSTMENT_LIMITS_MISSING` (if `adjustmentRulesEnabled && !adjustmentLimitsConfigured`)
- Runtime: `RUNTIME_EVIDENCE_UNAVAILABLE`, `RUNTIME_NOT_EXERCISED`, `RUNTIME_ATTENTION`, `RUNTIME_FAILED`, `RUNTIME_BINDING_INVALID` (when `READY && !bindingValid`)
- Options: `CAP_EMERGENCY_STOP`, `CAP_OPEN_CRITICAL_BUGS`, `CAP_TESTS_BLOCKED`, `CAP_TEST_STATUS_UNAVAILABLE`

---

## 4. Facts contract (`BuilderReadinessFacts`)

```ts
interface BuilderReadinessFacts {
  core: {
    hasName: boolean;
    hasFamily: boolean;
    hasMarket: boolean;
    enabledLegCount: number;
    allEnabledLegsValid: boolean;
  };
  risk: {
    hasEntryRules: boolean;
    hasExitRules: boolean;
    hasStopLoss: boolean;
    hasRiskPolicyStop: boolean;
    hasPositionOrPortfolioLimit: boolean;
  };
  kavach: {
    planPresent: boolean;
    planValid: boolean;
    monitoringConfigValid: boolean;
    identityValid: boolean;
    hasEnabledStageTrigger: boolean;
    riskPolicyConsistent: boolean;
    adjustmentRulesEnabled: boolean;
    enabledStageCount: number;
  };
  adjustments: {
    hasEnabledStages: boolean;
    allEnabledStagesHaveTrigger: boolean;
    stageConstraintsValid: boolean;
    legacyAdjustmentsValid: boolean;
    adjustmentLimitsConfigured: boolean;
  };
  runtime: {
    evidenceStatus: "UNAVAILABLE" | "NOT_EXERCISED" | "ATTENTION" | "FAILED" | "READY";
    bindingValid: boolean;
    successfulExecutionCount: number;
    failedExecutionCount: number;
    pendingExecutionCount: number;
    openFailedAlertCount: number;
    stoppedByStopLoss: boolean;
  };
  options: {
    emergencyStopped: boolean;
    openCriticalBugs: number;
    blockedTests: boolean;
    testStatusUnavailable: boolean;
  };
}
```

`BuilderReadinessResult`:

```ts
{
  score: number;                    // one decimal, 0-100
  scoreBand: "ready" | "almost_ready" | "in_progress" | "needs_work" | "not_started";
  scoreLabel: string;
  rawScore: number;
  scoreBreakdown: { core: number; risk: number; kavach: number; adjustments: number; runtime: number };
  capped: boolean;
  capReasonCode: string | null;
  runtimeEvidenceStatus: BuilderRuntimeEvidenceStatus;
  blockerCodes: string[];
}
```

Extraction from `Strategy` (Phase 1 frontend / Phase 3 backend) maps:
- core/risk from strategy fields (`info`, `market`, `legs`, `entryRules`, `exit`/`exitConfig`, `stopLoss`/`stopLossConfig`, `riskPolicy`, `position`, `portfolio`).
- kavach/adjustments from `strategy.adjustmentPlan` validated with the canonical frontend `validateAdjustmentPlan(plan, strategy, strategy.riskPolicy)` (backend uses its canonical `validateAdjustmentPlan` equivalent) and `strategy.adjustments`.
- runtime from `getKavachAdjustmentStatus(strategyId)` payload using the classifier above.

---

## 5. Shared conformance vectors

`docs/contract-parity/builder-readiness-vectors.json` freezes:
- weights and cap tables above;
- **12 test vectors** covering: complete+executed trades; config-ready/no trades; runtime unavailable; runtime attention; runtime failed; Kavach plan missing; Kavach plan invalid; enabled adjustments with no stage/trigger; explicit disabled Kavach plan; emergency-stop cap; blocked-tests cap; partial core/risk config.
- Each vector contains the exact `facts` input and expected `score`, `rawScore`, `scoreBreakdown`, `scoreBand`, `scoreLabel`, `capped`, `capReasonCode`, `runtimeEvidenceStatus`, `blockerCodes`.

Phase 1 frontend engine and Phase 3 backend mirror must both pass every vector; extraction classifiers get additional unit tests in their respective phases.

---

## 6. Phase 1–5 implementation map (next)

| Phase | Deliverables | Primary files |
|---|---|---|
| **1** | Pure frontend scoring engine + facts extraction + runtime classifier; vectors test; builder-summary exposure | `frontend/src/lib/strategy-builder-readiness.ts`, `builder-summary.ts`, tests |
| **2** | Builder context panel 0–100 score, breakdown, blockers, honest runtime evidence state | `components/builder/builder-context-panel.tsx`, Kavach section |
| **3** | Backend mirror + overview fields + config metrics + alerts; no external calls in metrics loop | `backend/src/modules/strategy-testing/builder-readiness.ts`, `readiness-summary.ts`, `strategy-testing.service.ts`, `monitoring.controller.ts`, `alerts.yml` |
| **4** | Readiness page/dashboard/strategy-details show Builder/Kavach/adjustment breakdown; on-demand read-only runtime evidence with unavailable/not-exercised labels | `strategy-readiness.ts`, `app/readiness/page.tsx`, `app/dashboard/page.tsx`, `app/strategies/[id]/docs/page.tsx` |
| **5** | Help/docs/evidence + full verification; optional separately-authorized deploy | `help-page-articles.ts`, evidence docs, test runs |

**Non-goals:** changing the existing handoff score, activating/approving strategies, placing orders, direct Kuber Alpha/Vega/Middleware calls, claiming executed adjustment trades without Kuber evidence.

**Verification for Phase 0:** JSON fixture parses; every vector's expected values match the frozen formula (checked with a one-off calculation); no source/config/flag change.

---

## 7. Implementation status (Phases 1–5, 02 Jan 2027)

- **Phase 1:** `frontend/src/lib/strategy-builder-readiness.ts` (pure scorer, facts extraction, runtime classifier) + `builder-summary.ts` exposure + **29 frontend tests** (12 shared vectors, extraction, classifier, Builder summary).
- **Phase 2:** `frontend/src/components/builder/builder-readiness-section.tsx`, context panel integration with read-only saved-strategy Kavach fetch, Step 7 inline summary + **5 UI tests**.
- **Phase 3:** `backend/src/modules/strategy-testing/builder-readiness.ts` mirror + `readiness-summary.ts` metrics + `strategy-testing.service.ts` overview fields/summary + `monitoring.controller.ts` metrics + `alerts.yml` Builder/Kavach alerts + **7 backend tests** (12 shared vectors, extraction, overview, metrics, Prometheus/NaN).
- **Phase 4:** `frontend/src/components/readiness/builder-readiness-ui.tsx`, readiness page per-row Builder breakdown + on-demand read-only trade evidence + bank summary, dashboard compact summary/bank Builder score, strategy details Builder readiness card + **5 new UI tests** + row propagation test.
- **Phase 5:** help articles (`kuber-alpha-readiness`, `builder-overview`, `strategy-details`) + help coverage guard + completion report/evidence + full verification and clean-checkout checks. See `docs/READINESS_SCORE_COMPLETION_REPORT_2027-01-02.md`.
