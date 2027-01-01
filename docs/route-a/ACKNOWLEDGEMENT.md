# Route A Alignment — Programme Acknowledgement

**Date reconstructed:** 01 Jan 2027 (Sprint 10 documentation closeout)
**Status:** **PENDING — NOT SIGNED.** Reconstructed from the approved Route A sprint plan; no signatory names or signatures have been fabricated or supplied.

---

## 1. Purpose

Record the agreed scope/boundaries and the named owners/responsibilities for Strategy Factory's Route A alignment work. This document remains **PENDING** until the programme owner and component owners confirm names/roles and acknowledge the boundaries in writing.

---

## 2. Scope acknowledgement (Strategy Factory side)

By proceeding with Route A Sprints 0–7 internal delivery and Sprint 8 (external-gated PAPER E2E), the parties acknowledge:

1. **Chain:** Input Sources → **Strategy Factory** → Main Kuber Alpha → common Kuber Alpha Middleware (Rulebook + Risk/RMS) → Vega → return flow to Main Kuber Alpha/Strategy Factory.
2. **Strategy Factory boundary:** owns strategy design/definitions, input-source configuration/ingestion (SF-adapter side), strategy evaluation/eligibility, canonical strategy publication (S6) and Route A signal/request publication **to Main Kuber Alpha only**, plus **read-only** return-status consumption. **No** direct Middleware/Vega/broker/order path, no execution/trading UI, no activation/deployment/order placement by Strategy Factory.
3. **PAPER-only / flags OFF:** all Route A feature flags default OFF; enabling requires `ROUTE_A_ENV=PAPER`, `ROUTE_A_PAPER_ONLY=true`, non-production and valid Main Kuber Alpha service-auth configuration (startup fails closed otherwise). No production/live enablement in this programme.
4. **Contract-first:** S6 paths and return callback path are frozen; RC1-draft signal/callback schemas are version `1.0`; additions/changes require owner confirmation and change record. `ROUTE_A_CONTRACT_STATUS` is never self-set to `SIGNED`/`PAPER_APPROVED`.
5. **Identity owned by Kuber:** explicit `externalStrategyId`/`ownerSubLogin`/`sourceId` mapping only; no auto-assertion of customer identity/Sub Login; no auto-map of the 27 strategies; no direct Vega IDs or credentials in SF signals.
6. **Evidence-based honesty:** no finding closed on documents/unit/contract/scratch-DB tests alone; PAPER E2E evidence required where specified (SF-01 real source connector evidence; SF-02/SF-03/SF-04/RET-02 PAPER flow; ADM-03/MKA-03 Kuber-led confirmation). No fabricated credentials, connections, approvals, PAPER samples or sign-offs.
7. **Gate 4 separate:** Gate 4 live-trading authorization remains separate and **NOT SIGNED**; live trading is NOT AUTHORISED. Strategy Factory work does not grant live authorization.
8. **Legacy preserved:** legacy `/api/v1/strategy-imports` sync/tables remain untouched; Route A uses separate additive tables/workers/endpoints.
9. **Working tree:** baseline tree was already dirty/uncommitted; Route A changes remain on `feature/route-a-alignment` without destructive reset/push; separate review/commit/approval process required.
10. **External dependencies:** Sprint 8 PAPER E2E is blocked until E1–E8 inputs and written PAPER sign-off are supplied (see §4 and `SPRINT8_ENTRY_GATE_PREFLIGHT.md`).

---

## 3. Ownership roles (to be confirmed — currently TBD)

| Role | Named owner | Status |
|---|---|---|
| Programme owner / Route A initiative | TBD — pending confirmation | PENDING |
| Strategy Factory component owner | TBD — pending confirmation | PENDING |
| Strategy Factory alternate/technical reviewer | TBD — pending confirmation | PENDING |
| Main Kuber Alpha owner (E1/E2/E6/E8) | TBD — pending confirmation | PENDING |
| Kuber Alpha middleware / Rulebook / Risk owner | TBD — pending confirmation | PENDING |
| Vega PAPER operator / mapping owner | TBD — pending confirmation | PENDING |
| Source owner — Aalap Call | TBD — pending confirmation | PENDING |
| Source owner — Stock Options | TBD — pending confirmation | PENDING |
| Source owner — Spread Watch | TBD — pending confirmation | PENDING |
| Source owner — Delta Screener / other screeners | TBD — pending confirmation | PENDING |
| Management Gate 4 signatory (separate from Route A) | TBD — separate process, NOT SIGNED | NOT SIGNED |

No names/signatures are invented. The programme owner should complete this table before PAPER enablement.

---

## 4. External input ownership register (E1–E8, all OPEN)

| ID | Input | Owner role | Status | Fallback until supplied |
|---|---|---|---|---|
| E1 | PAPER S6 `StrategyFactory:PushEnabled=true`, PO-9 service principal/secret accepted by Gateway, test `ownerSubLogin`/`sourceId`, health/status verification | Main Kuber Alpha owner | OPEN | Flags OFF; local mock S6 only |
| E2 | Main Kuber Alpha Route A RC1 endpoints (`POST /api/v2/route-a/signals`, `GET .../status`), PAPER base URL | Main Kuber Alpha owner | OPEN | Flags OFF; local mock Route A only |
| E3 | Owner/Sub Login & source mapping rules; `externalStrategyId` convention; 27-strategy mapping | Programme/Kuber owner | OPEN | Explicit mapping table only; no auto-map |
| E4 | Source owner APIs/credentials/contracts (Aalap, Stock Options, Spread Watch, Delta Screener, other) | Source owners | OPEN | Labelled PAPER test source only; SF-01 open |
| E5 | PAPER test strategies, expected Rulebook/Risk outcomes, source event examples | Programme owner + Kuber/middleware/source owners | OPEN | Existing 27 READY candidates; no selection |
| E6 | Formal RC1 acceptance/`PAPER_APPROVED` + contract change sign-off; answers to Q-01…Q-21 | Programme + Kuber owner | OPEN | `ROUTE_A_CONTRACT_STATUS=TBD` |
| E7 | Callback secret/key choice, callback network allowlist, reconciliation expectations | Kuber + SF owners | OPEN | Local signed callback simulator only |
| E8 | Kuber identity/Vega explicit operator mapping confirmation for PAPER | Kuber/Vega operator | OPEN | No mapping asserted in PAPER |

---

## 5. Acknowledgement & signature block (PENDING — blank)

We acknowledge the scope/boundaries in §2 and the ownership/input responsibilities in §3–§4. No signatures below are recorded in this reconstructed document.

| Role | Name | Signature / reference | Date (UTC) |
|---|---|---|---|
| Programme owner |  |  |  |
| Strategy Factory component owner |  |  |  |
| Main Kuber Alpha owner |  |  |  |
| Kuber middleware/Rulebook/Risk owner |  |  |  |
| Source owner representative(s) |  |  |  |

**Gate 4 live-trading authorization:** separate management sign-off — **NOT SIGNED** (not part of this acknowledgement).
