# Strategy Factory — Existing Live Ecosystem Completion & Activation Classification

**Date:** 01 Jan 2027
**Component:** Algo Strategy Builder (Strategy Factory) — Route A segment of the four-system ecosystem
**Governing policy:** Common Master Prompt — Existing Live Ecosystem Activation & Completion
**Boundary:** Strategy Factory owns strategy creation, configuration, validation, documentation and canonical publication/mapping to Main Kuber Alpha. It never activates strategies, places orders, or calls Middleware/Vega/brokers directly. Main Kuber Alpha remains activation/execution authority; mandatory security/RMS/RBAC/ownership/audit controls remain intact.

---

## 1. Classification of pending/disabled conditions

| Classification | Item | Decision / action |
|---|---|---|
| **READY** | Strategy authoring, validation, versioning, governance, canonical definition export, Route A mapping API, S6 canonical push client/outbox, signal contract/eligibility/producer/dispatch, source Route A intake, signed return callback/reconciliation, read-only status/health APIs and UI | Verified by unit/contract/HTTP/mock tests and build; kept enabled. |
| **ACTIVATE** | **Route A mapping & canonical deployment operator panel** on `/readiness` (admin/trader) | Added in this pass: explicit owner/source/externalStrategyId mapping, canonical S6 push enqueue/process/retry, remote status refresh/reconcile. Flag-gated (S6 push actions disabled while `ROUTE_A_CANONICAL_PUSH_ENABLED=false`), audited, backend RBAC enforced. Mapping configuration can be prepared while flags are OFF without external calls. No strategy activation/order/execution controls. |
| **FIX REQUIRED** | Internal Route A contract/flow bugs (Kuber validation alignment, status mapping, callback secret precedence, GAP watermark, canonical retry/status aggregates, source owner mismatch, frozen callback path) | **Fixed** in `BUGFIX_AND_HARDENING_2027-01-01.md`; tests added; no known open internal code defect in Route A suite. |
| **DEVELOPMENT REQUIRED** | Real provider connectors for Stock Options / Spread Watch / Delta Screener and real Aalap PAPER handshake; live PAPER route-a end-to-end against deployed Main Kuber Alpha | SF-side intake/adapter scaffolding and Aalap adapter path are implemented and tested with local fakes; owner API contracts/credentials and Kuber PAPER deployment are not present in this environment. No connector invented. |
| **AUTHORIZATION REQUIRED** | PAPER S6 `StrategyFactory:PushEnabled=true` + matching PO-9 service principal/shared secret; Main Kuber Alpha PAPER deployment/restart/base URL and approved flags; selected ownerSubLogin/sourceId/strategy + strict Kuber PAPER prerequisites (Customer, canonical `STR-` ACTIVE via four-eyes lifecycle, external map, source binding, one eligible broker account, Rulebook/PAPER policy, Vega mapping); RC1 `PAPER_APPROVED`/`SIGNED` sign-off + `definitionSha256` scope; callback secret/allowlist and `EventDelivery:Enabled`; Gate 4 live authorization; source-owner credentials/contracts | Genuine external/mandatory owner decisions and secrets — **not fabricated, not bypassed**. Tracked in `CONTRACT_V1_GAPS.md` (E1–E8). SF flags remain OFF. |
| **NOT APPLICABLE** | Restoring live execution/order/position/broker UI or direct Vega/TalkTrade paths inside Strategy Factory; SF-side mock/paper trading as final acceptance for execution | Strategy Factory has no execution path by architecture (Stage 2 boundary). Execution/runtime validation is owned by Kuber Alpha/Vega; SF's actual runtime verification is mapping/canonical publication against Main Kuber Alpha when external inputs are supplied. |

---

## 2. What was activated / implemented in this pass

- **Activated UI capability (safe, config/deployment-only):** `frontend/src/components/route-a/route-a-operator-panel.tsx` mounted on `/readiness` alongside the existing read-only status panel.
  - Admin/trader role-gated; analyst/viewer see read-only note; backend RBAC still enforces.
  - Save explicit Route A mapping (`PUT /api/route-a/strategies/:strategyId/mapping`).
  - When canonical push flag is ON: queue S6 push, process queue, retry failed/rejected/dead-letter rows, refresh remote status, reconcile mappings.
  - No activation, order, strategy-start, Vega, broker or execution endpoints; architecture guard updated to enforce this and to restrict new frontend API paths to `/route-a/...` only.
- **Completed deployment/mapping gap:** operators no longer need raw API calls for Route A mapping/canonical push; the capability was already approved on the backend and remains flag/RBAC/audit controlled.
- **No obsolete safety control removed:** PAPER-only startup guard, production refusal, flag defaults OFF, service-auth signing, RBAC, audit logging, ownership checks, Gate 4, and no-direct-execution boundary were preserved.

---

## 3. Verification performed

| Check | Result |
|---|---|
| Route A backend targeted tests (7 files) | **98/98 passed** |
| Route A security/architecture guard | **11/11 passed** (including updated frontend boundary guard) |
| Frontend Route A tests (`route-a.test.tsx` + new `route-a-operator.test.tsx` + help coverage) | **27/27 passed** (8 + 3 + 16) |
| Backend `tsc --noEmit` | exit 0 |
| Frontend `tsc --noEmit` | exit 0 |
| Full suites | backend **73/13 files, 805 passed / 66 skipped (871)**; frontend **56 files / 506 passed**; concurrent unrelated worktree changes preserved |
| `route-a:paper-preflight` | exit 1; 5 blockers + 1 warning (flags OFF, contract TBD, allowlist/source IDs/sign-off missing) — fail-closed |

## 4. Genuine remaining blockers (owner/Kuber inputs only)

1. E1 PAPER S6 enablement/PO-9 service principal + matching shared secret; test owner/source IDs.
2. E2 Main Kuber Alpha PAPER deployment/restart + base URL/TLS + approved flags (`RouteA:Enabled`, Execution Authority/Policy, `EventDelivery:Enabled`) + callback base URL/allowlist.
3. E3/E5/E8 selected PAPER strategy/ownerSubLogin/sourceId/externalStrategyId + Kuber PAPER Customer/canonical ACTIVE/external map/source binding/broker account/Rulebook/Vega mapping + expected outcomes.
4. E4 source-owner APIs/credentials/contracts (Aalap handshake; Stock Options/Spread Watch/Delta Screener).
5. E6 written RC1 acceptance / `ROUTE_A_CONTRACT_STATUS=PAPER_APPROVED`/`SIGNED` + `definitionSha256` scope confirmation.
6. E7 callback secret/allowlist choice (dedicated preferred; shared PAPER fallback allowed) + reconciliation expectations.
7. Gate 4 / production live authorization — separate mandatory management/broker/security gate; **NOT SIGNED**; SF never orders.

No finding is marked closed on unit/contract tests: SF-01 OPEN/PARTIAL, SF-02 PARTIAL, SF-03 OPEN, SF-04 PARTIAL, ADM-03/MKA-03 PARTIAL contribution, RET-02 OPEN/PARTIAL.
