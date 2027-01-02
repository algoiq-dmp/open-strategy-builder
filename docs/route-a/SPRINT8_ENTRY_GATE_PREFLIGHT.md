# Route A Alignment — Sprint 8 Entry-Gate Preflight (PAPER E2E)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment` (uncommitted; baseline HEAD `b9a8ffd5a4c9891ed2d5d39f0d20b748a670792c`)
**Sprint:** 8 / WP6 (PAPER E2E and finding closure) — **EXTERNAL-GATED**
**Verdict:** **BLOCKED AT ENTRY GATE — PAPER E2E NOT EXECUTED**
**Gate 4:** **NOT SIGNED** · Live trading NOT AUTHORISED · No flags changed · No external mutation calls · No activation/orders.

> **Post Kuber-response update (01 Jan 2027):** Kuber Alpha has now implemented the Route A endpoints in code (`Ka2RouteAController`/`Ka2RouteASignalService`, tests `RouteASignalTests` 6/6) and issued its E1–E8 response — but they are **not deployed/restarted**, PAPER flags remain OFF and PAPER base URL/TLS is not supplied (E2 still pending deploy). The earlier read-only source scan finding "no Route A endpoints in local Gateway source" is superseded by that response. E1 signed S6 health 401 remains a credential/principal mismatch, not a missing S6 endpoint. Refreshed SF `route-a:paper-preflight` output: **exit 1**, `readyForPaperE2E:false`, **5 blockers** (flags not enabled, contract TBD, allowlist empty, source IDs empty, PAPER sign-off missing) + **1 warning** (`ROUTE_A_RETURN_CALLBACK_SECRET_SHARED` shared service-secret fallback; dedicated callback secret recommended). SF alignment details and tracker: `KUBER_ALPHA_ROUTE_A_ALIGNMENT_CONFIRMATION_2027-01-01.md`, `CONTRACT_V1_GAPS.md`. No PAPER E2E was executed; E1–E8 all remain pending/blocked.

---

## 1. Why Sprint 8 is blocked

Sprint 8 may start only after the external inputs E1–E8 and written PAPER sign-off are supplied (see `ROUTE_A_SPRINT_PLAN_2027-01-01.md` §8 and `ROUTE_A_COMPLETION_REPORT.md` §9). Preflight on 01 Jan 2027 found **none** of the required external PAPER inputs present in the workspace/environment:

- No Route A enablement in local env: `backend/.env.local` and `backend/.env` contain **no** `ROUTE_A_*` keys; every Route A flag is absent/default **OFF**; `ROUTE_A_ENV` unset → `DISABLED`; contract status default `TBD`; allowlist/source IDs/default owner/callback secret all empty; no PAPER sign-off reference/file.
- Local Main Kuber Alpha Gateway is reachable (`GET http://127.0.0.1:5002/api/health` → **200**), but:
  - unsigned `GET /api/v2/strategy-factory/health` → **401** (service auth required);
  - signed S6 health using the currently configured SF credential (`KUBER_ALPHA_SERVICE_ID=strategy-factory` + local `KUBER_ALPHA_SERVICE_SECRET`) → **401 UNAUTHORIZED** → configured SF credential/service principal is **not accepted** by the running Gateway (E1 not proven, owner confirmation/PO-9 principal/secret required);
  - read-only scan of the local Kuber Gateway source (`E:\Kuber Alpha080826_Rohit\KuberAlpha_Deployment_Package\KuberAlpha.Gateway\**\*.cs`) found **no** `route-a` / `RouteA` endpoint/controller references → Main Kuber Alpha Route A RC1 endpoints are not implemented/deployed on the local Gateway (E2 not met). Unsigned `GET /api/v2/route-a/signals` returned 401 from the global auth fallback, which does not establish endpoint existence.
  - Local Gateway `appsettings.Local.json` shows an S6 `PushEnabled` value, but signed health rejected authentication; PAPER S6 enablement/principal must be confirmed by the Kuber owner, not self-asserted by Strategy Factory (E1).
- Source connectors remain as documented in `SOURCE_CONNECTOR_MATRIX.md`: Aalap **CONFIG_ONLY** (real credentials/base URL/PAPER webhook handshake/owner sign-off missing); Stock Options, Spread Watch, Delta Screener **BLOCKED_OWNER** (no API/webhook contracts, samples, credentials or execution field mapping). Labelled PAPER test source exists but is not a real connector and cannot close SF-01 (E4).
- No PAPER test strategies / expected Rulebook & Risk outcomes / source event examples selected (E5); existing 27 strategies are READY candidates only.
- No formal RC1 acceptance/`PAPER_APPROVED` sign-off (E6); `ROUTE_A_CONTRACT_STATUS=TBD`.
- No callback secret/key choice or callback network allowlist confirmation (E7); dedicated callback secret absent.
- No Kuber identity/Vega PAPER mapping confirmation (E8); Route A mappings remain 0 and no mapping was asserted.

Consequently, **no PAPER positive-path run, failure drill against external systems, evidence capture, or finding status change was performed**. Findings remain as in the completion report (SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL).

---

## 2. Preflight checks executed (all local/read-only)

| Check | Result | Evidence |
|---|---|---|
| Fail-closed preflight script | **exit 1**, `readyForPaperE2E: false`, **5 blockers + 1 warning** (refreshed post-alignment; earlier snapshot was 6 blockers before shared callback-secret fallback warning rule) | `backend/scripts/route-a-paper-preflight.cjs`; JSON saved to `docs/route-a/evidence/sprint8-preflight.json` |
| SF env Route A keys | all 5 flags absent/false; contract TBD; allowlist 0; source IDs 0; callback secret false; signoff absent | `sprint8-preflight.json` `config`/`inputs`; `.env.local`/`.env` key presence scan (no values printed) |
| Live SF API flags proof | `/api/route-a/health` 200 `DISABLED`; `/api/route-a/status` 200 `DISABLED`, flags false, mappings 0, signals 0, returns 0, source events 0, blockers flags-disabled; no secret leak | authenticated read-only calls to `http://localhost:8031/api` |
| Live SF fail-closed actions | `POST /api/integration/kuber-alpha/route-a/return-events` → **503**; `POST /api/route-a/returns/reconcile` → **503** | live checks |
| Main Kuber Alpha health | `GET http://127.0.0.1:5002/api/health` → **200** | read-only probe |
| Main Kuber Alpha S6 auth | unsigned `/api/v2/strategy-factory/health` → **401**; signed with configured SF credential → **401 UNAUTHORIZED** | read-only probe; no secret printed |
| Main Kuber Alpha Route A endpoints | none found in local Gateway source (`*.cs` scan: 0 matches for `route-a`/`RouteA`) | read-only source scan; no Kuber files modified |
| Route A tables/mappings | Route A tables 0 rows; 27 strategies all `READY`, 0 ACTIVE; completed migrations 25 | read-only DB/API checks from Sprint 7; unchanged |
| Written PAPER sign-off | absent (`ROUTE_A_PAPER_SIGNOFF_REF` unset; `docs/route-a/PAPER_E2E_SIGNOFF.json` absent) | preflight inputs |
| Governance/readiness | `npm run verify:readiness` 14/14 in Sprint 7; unchanged (no app source changed in Sprint 8 preflight) | Sprint 7 evidence |

### Preflight blockers (from script output)

```text
ROUTE_A_FLAGS_NOT_ALL_ENABLED: ROUTE_A_CANONICAL_PUSH_ENABLED, ROUTE_A_SIGNAL_FEED_ENABLED,
  ROUTE_A_SOURCE_INTAKE_ENABLED, ROUTE_A_RETURN_CALLBACK_ENABLED, ROUTE_A_RECONCILIATION_ENABLED
ROUTE_A_CONTRACT_NOT_SIGNED: ROUTE_A_CONTRACT_STATUS is TBD
ROUTE_A_PAPER_STRATEGY_ALLOWLIST_EMPTY
ROUTE_A_SOURCE_IDS_EMPTY
ROUTE_A_RETURN_CALLBACK_SECRET_MISSING
ROUTE_A_PAPER_SIGNOFF_MISSING
```

**Clarification (Sprint 10 closeout):** `sprint8-preflight.json` reports `noExternalCallsMade: true` for the **preflight script itself** (it reads local env/config only). Separately, the manual preflight checks listed above included **read-only local** HTTP probes of the local Main Kuber Alpha Gateway (`/api/health` 200, unsigned/signed S6 health 401); no PAPER signals, orders or mutating external calls were made.

External evidence additionally shows E1 (signed S6 health 401) and E2 (no Route A endpoints in local Gateway) are not met.

---

## 3. Entry-gate matrix (E1–E8)

| ID | Required input | Preflight status | Evidence / owner action needed |
|---|---|---|---|
| **E1** | PAPER S6 `StrategyFactory:PushEnabled=true`, PO-9 service principal/secret, test `ownerSubLogin`, test `sourceId`, health/status verification | **OPEN** | Local Gateway reachable; signed S6 health with configured SF credential returned **401 UNAUTHORIZED** → owner must enable PAPER S6, provision/confirm service principal + shared secret and test owner/source IDs |
| **E2** | Main Kuber Alpha Route A RC1 endpoints (`POST /api/v2/route-a/signals`, `GET .../status`) and PAPER base URL | **PENDING PAPER DEPLOY** | Kuber implementation exists in code (`Ka2RouteAController`/`Ka2RouteASignalService`, tests 6/6) but not deployed/restarted; owner must enable approved PAPER flags, deploy/restart PAPER Gateway and supply PAPER base URL/TLS |
| **E3** | Owner/Sub Login & source mapping rules; `externalStrategyId` convention; mapping of 27 strategies/definitions | **OPEN** | No mapping rules/selection supplied; Route A mappings 0 |
| **E4** | Source-owner APIs/credentials/contracts (Aalap Call, Stock Options, Spread Watch, Delta Screener, other screeners) | **OPEN** | Aalap CONFIG_ONLY; others BLOCKED_OWNER; no real connector credentials/contracts |
| **E5** | PAPER test strategies / expected Rulebook & Risk outcomes / source event examples | **OPEN** | 27 READY strategies as candidates only; no selection/expected outcomes |
| **E6** | Formal RC1 acceptance/`PAPER_APPROVED` + contract change sign-off | **OPEN** | `ROUTE_A_CONTRACT_STATUS=TBD`; code never self-sets SIGNED |
| **E7** | Callback secret/key choice, callback network allowlist, reconciliation expectations | **OPEN** | Dedicated callback secret absent; no allowlist confirmation |
| **E8** | Kuber identity/Vega mapping confirmation (explicit operator allocation; PAPER mapping) | **OPEN** | No PAPER mapping asserted; no auto-map performed |

---

## 4. Delivered in this (blocked) Sprint 8 attempt

- **Fail-closed preflight script:** `backend/scripts/route-a-paper-preflight.cjs` + npm script `route-a:paper-preflight` (`npm run route-a:paper-preflight` in `backend/`). Reads local env + compiled config, prints secret-free JSON report, exits **1** unless every PAPER precondition is present. It never enables flags or calls external services.
- **Preflight evidence JSON:** `docs/route-a/evidence/sprint8-preflight.json` (refreshed actual run output; `readyForPaperE2E: false`, **5 blockers + 1 warning**, `noExternalCallsMade: true`, `noFlagsChanged: true`, `gate4: NOT_SIGNED`). Earlier Sprint 8 snapshot had 6 blockers before the shared callback-secret fallback warning rule; no blocker was removed except the callback-secret item now conditional on shared fallback.
- **Env placeholder:** `backend/.env.example` adds non-secret `ROUTE_A_PAPER_SIGNOFF_REF=""` (written sign-off reference used by the preflight script).
- **PAPER execution runbook:** `docs/route-a/PAPER_E2E_RUNBOOK.md` — exact entry gates, enablement procedure (PAPER only), positive-path steps, failure drills, evidence capture template, finding-closure criteria and rollback for when inputs arrive.
- **This preflight report.**
- **Not done:** flags not enabled; contract status not changed; no external PAPER requests/signals/orders; no PAPER evidence; no finding closure; Gate 4 NOT SIGNED.

---

## 5. What is needed to unblock Sprint 8

1. **Written PAPER sign-off** from the programme owner / Kuber owner covering PAPER E2E scope (environment `PAPER`, Gate 4 still NOT SIGNED, allowed test strategies/sources), referenced by `ROUTE_A_PAPER_SIGNOFF_REF` and/or `docs/route-a/PAPER_E2E_SIGNOFF.json`:
   ```json
   {
     "signedOff": true,
     "environment": "PAPER",
     "scope": "ROUTE_A_PAPER_E2E",
     "signedBy": "<name / role>",
     "signedAt": "<ISO UTC>",
     "reference": "<written sign-off reference>",
     "gate4": "NOT_SIGNED"
   }
   ```
   *(This file is **not** present; template only — do not create with fabricated signatories.)*
2. **E1/E2 from Kuber owner:** PAPER S6 push enabled + PO-9 service principal/secret accepted by Gateway + test owner/source IDs; Main Kuber Alpha Route A RC1 endpoints deployed in PAPER + PAPER base URL; verification that signed S6 health and Route A status are reachable.
3. **E3/E5/E8:** confirmed `ownerSubLogin`/`sourceId`/`externalStrategyId` mapping rules and PAPER test strategy selection + expected Rulebook/Risk outcomes; explicit operator mapping confirmation (no auto allocation).
4. **E4:** real source credentials/contracts for at least the PAPER test source (Aalap handshake; or a labelled PAPER test source if owner accepts it for pipeline validation — note test source cannot close SF-01).
5. **E6/E7:** formal RC1 acceptance / contract status set to `PAPER_APPROVED`/`SIGNED` (never auto-set by code), dedicated callback secret/key and callback network allowlist, reconciliation expectations.
6. Then in a PAPER-only environment: set Route A flags/PAPER allowlist/owner/source IDs/callback secret **only** for the test, run `npm run route-a:paper-preflight` until exit 0, and execute `PAPER_E2E_RUNBOOK.md`. Never enable in production; never change Gate 4.

Status of Route A programme remains: **internal code-complete (Sprints 0–7), Sprint 8 blocked only by external inputs E1–E8 + written PAPER sign-off; findings not closed.**
