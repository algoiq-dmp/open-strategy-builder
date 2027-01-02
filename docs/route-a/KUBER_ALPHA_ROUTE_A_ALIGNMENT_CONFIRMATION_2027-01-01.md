# Strategy Factory — Response to Kuber Alpha Route A Implementation & E1–E8 Response

**Date:** 01 Jan 2027
**From:** Strategy Factory (Route A implementation team)
**To:** Kuber Alpha / Main Kuber Alpha / common Middleware team
**References:**
- `KUBER_ALPHA_ROUTE_A_E1_E8_RESPONSE_2027-01-01.md` (Kuber Alpha implementation & E1–E8 response)
- `KUBER_ALPHA_DEVELOPMENT_REQUEST_AND_TEST_REQUIREMENTS_2027-01-01.md` (Strategy Factory handover)
- `docs/route-a/CONTRACT_V1_RC1_RESPONSE.md`

**Status:** Kuber Alpha response reviewed and alignment points confirmed. Strategy Factory-side alignment changes completed and committed locally on `feature/route-a-alignment` (commits `97fe263`, `23d03de`, `17c4c84`; branch pushed; PR #1); **all Route A flags remain OFF; PAPER E2E not started; findings remain OPEN/PARTIAL; Gate 4 NOT SIGNED; no orders/activation.**

---

## 1. Review result — confirmed

We reviewed Kuber Alpha's response and confirm:

1. **E2 routes are implemented in Kuber Alpha code** (`POST /api/v2/route-a/signals`, `GET /api/v2/route-a/signals/{signalId}/status` via `Ka2RouteAController` / `Ka2RouteASignalService`) but are **not deployed/active yet**: local Gateway not restarted, PAPER flags OFF, `RouteA:Enabled=false` default. This matches our current blocker E2.
2. **E1 S6 401 remains a credential/principal mismatch**, not a missing S6 endpoint. PAPER `StrategyFactory:PushEnabled=true`, matching shared `ServiceAuth:Secret` / PO-9 service principal and test owner/source must be provisioned via sealed channel; Strategy Factory will not self-assert or self-provision production/Kuber secrets.
3. **Kuber Alpha ownership prerequisites are stricter than SF local eligibility** and are accepted as the authority:
   - owner Sub Login `ACTIVE` (and Customer ownership via Customer Master);
   - canonical strategy `STR-…-Kxx-yy` `ACTIVE` (S6 push registers `REGISTERED_INACTIVE`; Kuber PAPER four-eyes lifecycle activation is required — SF never activates);
   - S6 external map matching `externalStrategyId`;
   - active source owned by the same Sub Login + active strategy-source binding;
   - exactly one ACTIVE execution-eligible broker account owned by the Customer;
   - active Rulebook assignment / approved PAPER policy flags.
   Strategy Factory's local checks (approval, canonical mapping, owner/source binding, allowlist) are necessary but not sufficient; Kuber Alpha remains the validating authority and no direct fallback exists.
4. **E3/E4/E5/E6/E7/E8 remain pending owner/external inputs** as documented (selected owner/source/strategy; source-owner contracts/credentials; expected outcomes; formal `PAPER_APPROVED` sign-off; callback URL/secret/allowlist; PAPER Customer/broker/Vega/Rulebook mapping). E4 real source connectors remain blocked unless the source owners deliver contracts; the labelled PAPER test source is test-only and will not close SF-01.

---

## 2. Alignment changes applied in Strategy Factory

### 2.1 Positive numeric token constraint (Kuber alignment note 3)

Kuber Alpha `Ka2RouteASignalService.ParseToken` requires a positive Int64 numeric token (JSON integer or numeric string). Strategy Factory accordingly tightened its Route A signal contract:

- `signal.token` now accepts only:
  - a positive safe JSON integer (`> 0`, integer, safe JS integer), or
  - a numeric string of decimal digits representing a positive Int64 (`1 … 9223372036854775807`).
- Numeric strings are normalized to canonical decimal digits (leading zeros stripped; e.g. `"00044014"` → `"44014"`).
- Rejected: alphanumeric tokens (`"ABC123"`, `"bad token!"`), zero (`0`, `"0"`, `"000"`), negative numbers, decimals (`44014.5`), and values above Int64 max.
- Error code remains `INVALID_SIGNAL_TOKEN`.
- Source intake (`buildRouteASignalFromEnvelope`) now also enforces the numeric token constraint and normalises numeric strings (e.g. `"00058626"` → `"58626"`); provider events with non-numeric/zero tokens are held at intake (`ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING` containing `signal.token`) rather than emitting an invalid request.
- Updated files: `backend/src/modules/route-a/route-a-signal.contract.ts`, `backend/src/modules/route-a/route-a-source-intake.service.ts`, `backend/src/__tests__/route-a-signal-producer.spec.ts`, `backend/src/__tests__/route-a-source-intake.spec.ts`, and `docs/route-a/CONTRACT_V1_RC1_RESPONSE.md`.
- Verification after change: Route A targeted tests **7 files / 91 tests passed** at initial alignment; after the subsequent bug-fix/hardening and operator-panel pass **7 files / 98 tests passed**; backend `tsc --noEmit` exit 0. Selected PAPER instruments must use their numeric exchange/Surya tokens.

### 2.2 Unknown status query — HTTP 404 `SIGNAL_NOT_FOUND` (Kuber alignment note 2/§3 item 6)

Confirmed Strategy Factory behavior matches Kuber Alpha's 404 semantics (no change required):

- `GET /api/v2/route-a/signals/{signalId}/status` returning HTTP **404 `SIGNAL_NOT_FOUND`** is parsed as remote not-found (`found=false`), not as an unknown transport error.
- For a signal whose POST outcome was UNKNOWN, 404 → SF can safely requeue/retry using the **same `signalId`, payload and `Idempotency-Key`** (no new signal/key).
- For reconciliation of an already locally ACCEPTED/PENDING row, 404 flags a mismatch (`mismatch=true`) and does **not** silently overwrite local status; operator/status query reconciliation remains visible.
- This is covered by existing dispatch tests (`route-a-signal-dispatch.spec.ts`: “503 unknown with status 404 requeues FAILED and retries with the SAME signalId/payload/Idempotency-Key”; “flags mismatch for accepted row when remote reports SIGNAL_NOT_FOUND without changing local status”).

### 2.3 Return-event subset (Kuber alignment note 5)

Confirmed Strategy Factory does **not** wait for `SIGNAL_ACCEPTED`, `TRADE`, or `POSITION` callbacks:

- A synchronous `202 ACCEPTED`/`200 idempotent replay` ACK from `POST /api/v2/route-a/signals` immediately sets the SF outbox status (`ACCEPTED` or `PENDING_MAIN`) with `routeARequestId` and `acceptedAt`; acceptance is **not** conditional on a later `SIGNAL_ACCEPTED` return event.
- Kuber Alpha's currently emitted callback subset is fully accepted:
  - `SIGNAL_REJECTED`, `ORDER_ACKNOWLEDGED`, `ORDER_PARTIALLY_FILLED`, `ORDER_FILLED`, `ORDER_REJECTED`, `ORDER_CANCELLED`, `ORDER_MODIFIED`.
- SF will still validate and accept `SIGNAL_ACCEPTED`, `TRADE`, `POSITION` if Kuber later adds them, but they are **not required** for PAPER or for terminal/reconciliation handling.
- Status/reconciliation continues via signed `GET /api/v2/route-a/signals/{signalId}/status`; return events update read-only feedback only (no execution/order UI or actions).
- Covered by dispatch/return tests: 202 ACCEPTED mapping test; a dedicated return-flow test keeps a synchronously accepted outbox `ACCEPTED` using only `ORDER_ACKNOWLEDGED`/`ORDER_PARTIALLY_FILLED`/`ORDER_FILLED` feedback (no `SIGNAL_ACCEPTED`/`TRADE`/`POSITION`); plus the return-flow/contract-matrix event matrix.

### 2.4 Callback secret coordination (Kuber alignment note 6)

- Kuber Alpha uses `RouteA:CallbackSecret` when configured; otherwise falls back to shared `ServiceAuth:Secret` for PAPER. Dedicated callback secret is **recommended**.
- Strategy Factory already supports both:
  - dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` (preferred), or
  - shared `KUBER_ALPHA_SERVICE_SECRET` fallback for PAPER (warning `ROUTE_A_RETURN_CALLBACK_SECRET_SHARED`).
- Updated `backend/scripts/route-a-paper-preflight.cjs`: missing dedicated callback secret is now a **warning** (not a blocker) when shared service secret is configured; still a blocker when no service/callback secret exists. Dedicated secret remains recommended for E7.
- Provisioning requirement: whichever choice is approved for PAPER, both sides must be configured with the same secret via sealed channel/vault (never in repo/docs/logs). Kuber Alpha callback base URL + network allowlist must be confirmed for E7.

### 2.5 `definitionSha256` / approval mapping (Kuber note E6)

- SF follows S6 push contract: only approved strategies send `approvalStatus=APPROVED`; `approvalEvidenceRef` optional (≤512); `canonicalDefinition` object + 64-hex `definitionSha256`; Kuber fingerprint per existing S6 formula `version|definitionSha256|canonicalDefinition`.
- Please confirm before PAPER whether `definitionSha256` is over the canonical definition object only (SF will align its S6 mapper/tests if any scope change is required). SF will not self-set `ROUTE_A_CONTRACT_STATUS` to `SIGNED`/`PAPER_APPROVED`.

### 2.5a Post-audit bug-fix / hardening pass (01 Jan 2027)

A follow-up code audit fixed remaining internal Route A bugs without changing external status: Kuber-aligned validation for idempotencyKey/externalStrategyId/sourceId/canonicalStrategyId/quantity/integer/LIMIT-SL price/SL-SL-M triggerPrice; source intake holds missing price/trigger and forwards provider `triggerPrice`; remote status parser handles Kuber `FILLED`/`PARTIALLY_FILLED`/`CANCELLED`/`RECEIVED`/`VALIDATED`/`UNKNOWN_RECONCILIATION_REQUIRED`; dedicated callback secret takes precedence exclusively; GAP no longer poisons sequence watermark; `retryOutbox` fails closed when flag OFF; canonical status summary/reconcile candidates use aggregate counts; source binding owner mismatch blocked; frozen callback path validated. Full details and verification: `BUGFIX_AND_HARDENING_2027-01-01.md`. E1–E8 remain pending; findings unchanged; Gate 4 NOT SIGNED.

### 2.6 Strict PAPER prerequisites (Kuber alignment note 4)

- SF has updated its handover/runbook references to reflect that all listed Kuber prerequisites must be satisfied before PAPER signal acceptance; SF will not activate strategies, self-map owner/source/strategy, or assert another customer's identity.
- E3/E5/E8 inputs remain required from Programme/Kuber owner; SF will only use the explicitly supplied PAPER ownerSubLogin, sourceId, canonical mapping and allowlist.

---

## 3. Current Strategy Factory verification after alignment

| Check | Result |
|---|---|
| Route A targeted tests (7 spec files) | **98/98 passed** (post bug-fix hardening + operator-panel guard) |
| Backend `tsc --noEmit` | **exit 0** |
| Route A flags in local env | **OFF** (no `ROUTE_A_*` keys in `backend/.env` / `backend/.env.local`; defaults in `.env.example` are OFF/TBD) |
| Contract status | **TBD** (unchanged; owner sign-off pending) |
| PAPER preflight | **still exit 1 / not ready** — 5 blockers (flags not enabled, contract not signed, allowlist empty, source IDs empty, PAPER sign-off missing) + 1 warning (`ROUTE_A_RETURN_CALLBACK_SECRET_SHARED`: shared service-secret fallback in use; dedicated callback secret recommended) |
| Findings | **OPEN/PARTIAL — unchanged** (SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL) |
| UI/deployment capability | Admin/trader **Route A mapping & canonical deployment** operator panel added on `/readiness` (mapping save; flag-gated S6 enqueue/process/retry/refresh/reconcile; no activation/order/execution controls) — see `PRODUCTION_ACTIVATION_CLASSIFICATION_2027-01-01.md` |
| Branch state | `feature/route-a-alignment`; Route A commits `97fe263` (backend), `23d03de` (frontend), `17c4c84` (docs/evidence); pushed to origin; PR #1 https://github.com/algoiq-dmp/open-strategy-builder/pull/1 |
| Gate 4 / live | **NOT SIGNED / NOT AUTHORIZED; no activation/orders** |

---

## 4. Remaining prerequisites before joint PAPER E2E

Strategy Factory is ready to proceed when Kuber Alpha/Programme supply via approved channels:

1. **E1:** PAPER Gateway flags approved and applied (`StrategyFactory:PushEnabled=true`, `RouteA:Enabled=true`, `ExecutionAuthority:Enabled=true`, `ExecutionPolicy:ContractEnabled=true`, `EventDelivery:Enabled=true` as approved), PAPER restart/deployment, and matching shared service secret/PO-9 principal (S6 signed health 200).
2. **E2:** PAPER base URL/TLS reachability + Route A endpoints deployed; return callback base URL/network allowlist and delivery worker enabled.
3. **E3/E5/E8:** selected PAPER test strategy/ownerSubLogin/sourceId, canonical `STR-` mapping active, PAPER four-eyes activation (Kuber lifecycle), Customer/broker/Vega/Rulebook mapping, expected Rulebook/Risk/Vega PAPER outcomes.
4. **E4:** real source-owner inputs if SF-01 closure is in scope; otherwise explicitly defer SF-01 with blockers recorded (PAPER test source may validate the pipeline but does not close SF-01).
5. **E6:** formal RC1/PAPER_APPROVED sign-off and `definitionSha256` scope confirmation.
6. **E7:** callback secret (dedicated recommended; shared PAPER fallback acceptable) + allowlist + reconciliation expectations.

After receipt, Strategy Factory will configure PAPER-only allowlisted fields in ignored local env, run the joint PAPER test matrix from handover §10, capture redacted evidence, and update finding statuses honestly. Production/live remains separately gated by Gate 4 (NOT SIGNED).
