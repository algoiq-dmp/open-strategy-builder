# Strategy Factory — Gated Handoff Pack for E1–E8 / Owner Controlled Validation (Deferred Archive)

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Status:** **DEFERRED / ARCHIVED pending owner decision** — per the owner's no-PAPER-testing decision, no PAPER tests are executed in this pass. Controlled live validation (bounded, monitored) only if explicitly authorized in writing by the owner; E1–E8 are otherwise not activated.
**Safety state:** all Route A flags **OFF**; `ROUTE_A_CONTRACT_STATUS=TBD`; Gate 4 **NOT SIGNED**; live not authorised; no credentials/secrets in this document; no Strategy Factory activation/orders/execution path.

---

## 1. Purpose

This pack lists the exact inputs, decisions and evidence required to move Strategy Factory Route A from internal implementation to an **owner-authorised** validation window (PAPER or, only if explicitly authorised, bounded controlled live). It is a handoff checklist — **nothing here has been requested through insecure channels, fabricated, or enabled**.

Current preflight (`npm run route-a:paper-preflight` in `backend/`) continues to fail closed: exit **1**, `readyForPaperE2E=false`, **5 blockers + 1 warning** (all flags OFF, contract TBD, empty strategy allowlist, empty source IDs, missing PAPER sign-off; shared callback-secret warning). `ROUTE_A_CONTRACT_STATUS` is never auto-set by code.

## 2. Required inputs / decisions (E1–E8)

| ID | Required input/decision | Exact details needed | Owner / provider | Delivery channel | Deferred status |
|---|---|---|---|---|---|
| **E1** | PAPER/approved S6 canonical push enablement + service principal | Main Kuber Alpha `StrategyFactory:PushEnabled=true` for approved window; `KUBER_ALPHA_SERVICE_ID=strategy-factory`; matching PO-9 shared secret (`KUBER_ALPHA_SERVICE_SECRET` / Kuber `ServiceAuth:Secret`); approved test `ownerSubLogin` + `sourceId`; PAPER Gateway restart confirmation. Prior signed S6 health returned 401 = credential/principal mismatch (endpoint exists, not an endpoint gap). | Kuber Alpha owner + Programme owner | Sealed channel; secret in vault/secret manager only | PENDING |
| **E2** | Main Kuber Alpha Route A deployment + reachable PAPER base URL | Deploy/restart PAPER Gateway with Route A code and approved flags (`RouteA:Enabled`, `ExecutionAuthority:Enabled`, `ExecutionPolicy:ContractEnabled`, `EventDelivery:Enabled`); PAPER base URL/TLS certificate trust; confirm exact S6/RC1 paths (`/api/v2/strategy-factory/*`, `/api/v2/route-a/signals`, `/api/v2/route-a/signals/{signalId}/status` and contract paths); callback base URL reachable from Kuber Alpha. Queue creation is not deployment; no deployment is claimed until Kuber ACK. | Kuber Alpha owner / PAPER operator | Approved ops channel | PENDING |
| **E3** | Strategy / owner / source / external strategy selection | Explicit selected PAPER (or authorised controlled) strategy subset; mapped `ownerSubLogin` (`^K[0-9]{2}-[0-9]{2}$`); `sourceId`; `externalStrategyId` (default `SF-STRAT-<uuid>`); approved+mapped canonical `STR-XXXXXX-Kxx-yy` identity; `ROUTE_A_PAPER_STRATEGY_ALLOWLIST` and `ROUTE_A_SOURCE_IDS`. SF never auto-maps or self-asserts ownership. | Programme owner + Kuber Alpha owner | Written selection + SF operator config (non-secret) / vault for secrets | PENDING |
| **E4** | Real source-owner contracts, credentials and owner-bound source binding (or explicit SF-01 deferral) | For Aalap Call: real base URL, credentials (`x-bypass`, username/password), webhook endpoint/secret confirmation, execution-field mapping for exits. For Stock Options / Spread Watch / Delta Screener (or other screeners): API/webhook contract, auth/signature specification, sample payloads, catalog feed, instrument token/execution-field mapping, credentials via sealed channel. **Every source (all types, webhook/poll/replay) must also provide an owner-bound Route A binding: `sourceId`, `sourceType`, `ownerSubLogin` (`^K[0-9]{2}-[0-9]{2}$`) equal to the mapped strategy owner/canonical `STR-…-Kxx-yy` suffix, `enabled=true`, strategy allowlist/execution defaults; legacy/unbound sources without `ownerSubLogin` are rejected fail-closed (`403 ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED`) before any event is stored.** Labelled PAPER test source is **not** a real connector and does not close SF-01. | Source owners (contracts + owner identity) + SF operator for non-secret binding config | Sealed channel/vault for secrets/credentials; written ownership confirmation for owner binding; no secrets in docs/logs | BLOCKED_OWNER (Aalap CONFIG_ONLY) |
| **E5** | Expected strategy outcomes + strict Kuber prerequisites | Selected strategy + expected Rulebook/Risk/Vega outcomes; Kuber PAPER prerequisites: Customer/owner + Sub Login ACTIVE and ownership data, canonical `STR-…-Kxx-yy` ACTIVE via PAPER four-eyes lifecycle, S6 external map, active same-owner source + binding, **exactly one** ACTIVE execution-eligible broker bank/account, active Rulebook/PAPER policy, Vega mapping. SF local eligibility is necessary but not sufficient; Kuber Alpha is authority; no direct fallback. | Programme owner + Kuber Alpha operator | Written approval/evidence plan | PENDING |
| **E6** | Written RC1 acceptance / contract status sign-off | Written acceptance of Route A contract RC1; `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED` or `SIGNED` (only set after written sign-off); confirm approval evidence reference mapping (`approvalEvidenceRef`) and canonical `definitionSha256` scope (`version|definitionSha256|canonicalDefinition` 64-hex). | Programme/Kuber owner | Written signed record referenced by ID/path; never self-set by code | PENDING (contract TBD) |
| **E7** | Callback authentication + network + reconciliation expectations | Choose dedicated `ROUTE_A_RETURN_CALLBACK_SECRET` (preferred; exclusive when set — shared service secret is not accepted) or explicitly approve shared `KUBER_ALPHA_SERVICE_SECRET` PAPER fallback (produces preflight warning); confirm callback URL frozen path `/api/integration/kuber-alpha/route-a/return-events`, network allowlist/firewall/TLS, nonce/timestamp tolerance expectations, reconciliation cadence and mismatch/dead-letter handling expectations. | Kuber Alpha owner + Programme owner | Sealed channel for secret; ops channel for allowlist/cadence | PENDING (dedicated secret preferred) |
| **E8** | Customer / Sub Login / broker / Rulebook / Vega PAPER mappings | Kuber operator allocation and written confirmation of PAPER Customer, Sub Login, broker bank/account (exactly one ACTIVE execution-eligible), Rulebook/PAPER policy and Vega StrategySet mapping for the selected strategy; no PAPER identity/Vega mapping is invented or asserted by SF. | Kuber Alpha operator/owner | Written confirmation + Kuber admin config | PENDING |

### Governance record discrepancy (separate from E1–E8)

- Strategy Factory preflight and local owner record report **Gate 4 NOT_SIGNED**, and live trading is not authorised.
- The live Kuber Alpha Gateway config reportedly contains `Gate4Status: "SIGNED_ATTESTATION"` without a signed evidence artifact reference (recorded in `REVIEW_FOLLOWUP_2027-01-01.md`).
- **Owner/programme action required:** reconcile the record with a signed evidence artifact. Until then SF keeps reporting **NOT SIGNED**, makes no activation/order claim, and leaves Route A flags **OFF**.

## 3. Controlled validation options (owner decision only)

| Option | Status | Prerequisites / bounds |
|---|---|---|
| **A. No validation now (default owner decision)** | **Active** | Keep all flags OFF; docs/evidence only; preflight stays fail-closed; findings remain OPEN/PARTIAL. |
| **B. PAPER validation** | **Deferred** — owner no-PAPER decision active | Only after E1–E8 inputs via approved channels, written sign-off, `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED`/`SIGNED`, preflight exit 0; use `PAPER_E2E_RUNBOOK.md` / `PAPER_TEST_STRATEGY_PLAN.md` (T1–T13) with approved PAPER allowlist/sources/owner; capture redacted evidence; no live activation. |
| **C. Bounded controlled live validation** | **Deferred** — only if explicitly authorised in writing by owner | Requires a bounded written scope: named strategy/owner/account, explicit time window, monitored run, kill/stop criteria, named operators, legal/broker/security approval, and Gate 4 signed evidence reference; no broad enablement; SF still never executes/activates/orders — validation is against Main Kuber Alpha controlled lifecycle with flags/PAPER-only guard policy as approved. |

No option B/C activity is started by this archive.

## 4. What SF engineering will do once inputs arrive

1. Record non-secret references (strategy/owner/source IDs, contract/sign-off reference) and store secrets only in the approved vault/sealed settings; never in repo/docs/logs.
2. Configure the approved Route A environment (PAPER-only guard, `ROUTE_A_CONTRACT_STATUS` only after written sign-off, allowlists/source IDs, mapped owner/source, callback secret/allowlist, base URL/service principal).
3. Run `npm run route-a:paper-preflight` and require exit **0**; verify `/api/route-a/health` and `/api/route-a/dashboard` show flags/config as approved.
4. Configure explicit mapping via `PUT /api/route-a/strategies/:strategyId/mapping` (no auto-map) and execute the approved bounded validation matrix; capture redacted request/ACK/callback/reconciliation evidence.
5. Update findings honestly against closure criteria (SF-01 remains OPEN until real connector evidence; no unit test closes a finding); keep PAPER and LIVE activation separate; do not align SF to `SIGNED_ATTESTATION` without the signed evidence reference.

## 5. Current safety statement

- All Route A flags OFF; no PAPER or live validation executed in this pass; no strategy activation, orders, broker/execution path, or credential changes.
- No fake connectors, credentials, approvals, runtime evidence or readiness; test source remains test-only.
- Source statuses unchanged: Aalap **CONFIG_ONLY**; Stock Options / Spread Watch / Delta Screener **BLOCKED_OWNER**; other screeners **CONFIG_ONLY/BLOCKED_OWNER**; PAPER test source **TEST_ONLY**.
- Findings remain: SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL.
- Gate 4 remains **NOT SIGNED**; live trading not authorised.

**Related docs:** `PAPER_E2E_RUNBOOK.md`, `PAPER_TEST_STRATEGY_PLAN.md`, `PRODUCTION_DEPLOYMENT_READINESS_CHECKLIST.md`, `STRATEGY_FACTORY_FINAL_INTEGRATION_READINESS_REPORT.md`, `SOURCE_ADAPTER_CONTRACT.md`, `REVIEW_FOLLOWUP_2027-01-01.md`.
