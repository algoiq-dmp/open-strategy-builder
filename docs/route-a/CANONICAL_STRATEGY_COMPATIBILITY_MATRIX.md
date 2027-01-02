# Canonical Strategy Definition — Strategy Factory / Kuber Alpha Compatibility Matrix

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`
**Scope:** Strategy Factory producer-side canonical export + shared static Kuber Alpha compatibility checks for the capability categories in the 2027-01-01 AI developer completion prompt.
**Evidence:** New conformance suite `backend/src/__tests__/canonical-strategy-matrix.spec.ts` (**13/13 passed**). Static/unit checks only — **no runtime, PAPER or live execution is claimed**. Kuber Alpha runtime verification remains external and unverified (0 runtime-verified capabilities).

**Coordination reference (read-only, Kuber repository not modified):**
- `KuberAlpha_Deployment_Package/docs/kuber-alpha-2.0/strategy-audit-2027-01-01/KA_STRATEGY_COMPATIBILITY_MATRIX.md`
- `KuberAlpha_Deployment_Package/docs/kuber-alpha-2.0/strategy-audit-2027-01-01/KA_STRATEGY_FACTORY_COMPATIBILITY_AUDIT.md`
- Kuber validator/runtime: `KuberAlpha.Engine/ControlPlane/CanonicalStrategyValidator.cs`, `CanonicalStrategyRuntime.cs`
- SF shared static validator: `backend/src/modules/kuber-alpha-compat/compatibility.ts` (`validateCanonicalCompatibility`, `KA_RUNTIME_SUPPORT`)
- SF exporter: `backend/src/common/canonical-strategy/canonical-strategy.ts` (`buildCanonicalEnvelope`)

---

## 1. Capability matrix

Legend: **PASS (producer/static)** = SF exporter builds a valid envelope and the shared Kuber static compatibility validator passes; **PARTIAL** = producer/static works or exports the configuration but runtime/schema capability or explicit field support is missing/gated; **MISSING/BLOCKED** = requires Kuber/Middleware/Vega change, owner decision or external evidence.

| Capability category | Strategy Factory producer support | Kuber Alpha schema/runtime support (static view) | SF conformance test evidence | Classification / gap |
|---|---|---|---|---|
| **Single-leg options** | Builds canonical envelope with 1 leg (`BUY`/`SELL`, CE/PE/FUT, strike method, expiry, quantity, lotRatio) | Generic leg validation + runtime leg order generation | `canonical-strategy-matrix.spec.ts` — "single-leg options" | **PASS (producer/static)**; runtime unverified |
| **Multi-leg options** | Arbitrary legs array, unique leg numbers/order preserved; generic multi-leg | Generic legs array/enabled leg evaluation; runtime orders per enabled leg | "multi-leg options" (3 legs) | **PASS (producer/static)**; multi-leg broker/runtime E2E unverified |
| **Ratio spreads** | `RATIO_SPREAD` family; per-leg `lotRatio` and `quantity` preserved | Generic `lotRatio`/quantity sizing within RMS caps | "ratio spread" (1:2, lotRatio preserved, cap-compatible) | **PASS (producer/static)**; explicit ratio runtime/broker qty unverified |
| **Iron condor / iron fly / butterfly** | Named families `IRON_CONDOR`, `IRON_FLY`, `BUTTERFLY`; 3/4-leg expressions with relative strikes | Generic multi-leg evaluation; no named product templates | "iron condor, iron fly and butterfly fixtures" | **PASS (producer/static)**; named product runtime unverified |
| **Straddle / strangle** | Named families `SHORT_STRADDLE`/`SHORT_STRANGLE` (and long variants); 2 legs CE/PE | Generic multi-leg evaluation | "straddle and strangle fixtures" | **PASS (producer/static)**; runtime unverified |
| **Calendar / diagonal** | `CALENDAR` / `DIAGONAL` families; per-leg `expiry` (`WEEKLY`/`MONTHLY`/`QUARTERLY`/`CUSTOM`) preserved | Leg expiry enum/resolver exists; no explicit calendar/diagonal runtime test | "calendar and diagonal fixtures preserve leg expiry" | **PARTIAL** — schema/static compatible; expiry resolution/contract-chain runtime data unverified (Kuber/Middleware/Vega) |
| **Dynamic strike selection (relative ATM/ITM/OTM)** | Builds ATM/ITM/OTM legs with `strikeDistance` | Runtime resolves ATM/OTM/ITM from contract chain (no explicit strikePrice needed) | "dynamic strike selection" relative assertion | **PASS (producer/static)**; market-data contract-chain runtime unverified |
| **Dynamic strike selection (DELTA / PREMIUM / EXPECTED_MOVE / PROBABILITY / FIXED_PRICE / TARGET_CREDIT)** | SF exports the authored method + strike parameters; **`FIXED_PRICE` now exports its explicit `fixedPrice` as `strikePrice`** (when finite > 0, or an explicit `strikePrice` input); other dynamic methods still export `strikePrice: null` (never invent a strike) | Static compatibility rejects any method outside `ATM/ITM/OTM` without an explicit `strikePrice > 0`; runtime `TryResolveStrike` fails closed for unsupported methods without explicit strike | "dynamic strike selection" per-method assertions: `FIXED_PRICE` with fixedPrice=24800 is compatible; other methods negative (`CANONICAL_RUNTIME_SUPPORT ... requires an explicit strikePrice`) | **FIXED_PRICE PASS (producer/static)**; other dynamic methods **PARTIAL / capability gap** — require Kuber/Middleware/Vega runtime support or an agreed contract change to populate explicit `strikePrice`; no contract change made without signed agreement |
| **Conditional entry / exit rules** | Nested AND/OR rule groups, rule fields/operators incl. `BETWEEN`, conditional stop group, target/partial/time exit, trailing stop | Rule allowlist/operators match shared `KA_RUNTIME_SUPPORT`; runtime evaluation exists (unit only) | "conditional entry/exit and conditional stop rules" | **PASS (producer/static)**; live/authorized tick evaluation unverified |
| **Parallel strategies** | Each strategy exports its own canonical identity/hash; distinct strategies produce distinct `snapshotHash`; duplicate-hash detector works | `StrategyRuntimeManager` supports multiple runtimes; concurrency/customer isolation unverified | "parallel strategies" + `assertDistinctStrategyHashes` | **PARTIAL** — producer/static isolation OK; simultaneous runtime/customer isolation unverified |
| **Dynamic strategy parameters** | `runtimeConfig` mapping (`parameterValues`, `tradingWindow`, `allowedInstruments`, `maxLots`, risk limits, etc.); unknown/over-cap values fail closed in shared validator | Runtime config allowlist/bounds validated (`RUNTIME_CONFIG_ALLOWLIST`, `QUANTITY_HARD_CAP`) | "dynamic parameters" positive + over-cap negative (`QUANTITY_HARD_CAP`) | **PASS (producer/static)**; live parameter/timeframe mapping unverified |
| **Versioning / hash** | Deterministic `snapshotHash` for same strategy version/content; version or content changes change hash; no wall-clock/operator variance | Canonical version/snapshot hash/import idempotency (Kuber unit tests); runtime modification workflow unverified | "versioning/hash" + existing `canonical-strategy.spec.ts` | **PASS (producer/static)**; end-to-end version rollout runtime unverified |
| **Customer-wise isolation** | Canonical envelope carries no customer credential/ownership leak; Route A canonical identity is owner-bound (`STR-XXXXXX-Kxx-yy` suffix = mapped `ownerSubLogin`, immutable after assignment) | Ka2 customer ownership/sub-login scoping exists; production ownership data/enforcement pending (Kuber `AUTHORIZATION REQUIRED`) | "customer-wise isolation" + `route-a-canonical-push.spec.ts` immutability/owner tests + eligibility owner tests | **PARTIAL (producer/static)** — SF identity isolation/static checks pass; Kuber customer enforcement/data + multi-customer runtime isolation external/pending |
| **Adjustment actions** | SF adjustment-rule catalog supports 10 UI/export actions (e.g. `ROLL_SHORT_LEG`); exporter preserves them | Shared Kuber static compatibility accepts only `EXIT_ALL`, `CLOSE_ALL`, `SQUAREOFF`, `TIGHTEN_STOP`; unsupported actions fail static compatibility | "adjustment capability gap is explicit" (supported `TIGHTEN_STOP` PASS; `ROLL_SHORT_LEG` flagged) | **PARTIAL / capability gap** — SF supports authoring more actions than Kuber static compatibility accepts; requires Kuber runtime capability or restricting pushed/live definitions; adjustment plan/riskPolicy activation gates remain separate |

### Summary counts (13 categories)

- **PASS (producer/static, runtime unverified):** 9 — single-leg, multi-leg, ratio, iron condor/iron fly/butterfly, straddle/strangle, relative dynamic strikes, conditional entry/exit, dynamic parameters, versioning/hash.
- **PARTIAL (producer/static or schema exists; runtime/external capability needed):** 4 — calendar/diagonal, dynamic strikes other than FIXED_PRICE/relative ATM-ITM-OTM, parallel strategies (runtime concurrency), customer-wise isolation (Kuber enforcement/data), plus adjustment action capability gap recorded as a separate row/gap.
- **MISSING/BLOCKED in SF:** none of the producer requirements; the gaps above require Kuber/Middleware/Vega capability, signed contract agreement, or authorized runtime evidence — not fabrication from SF.
- **Runtime verified:** **0** — no PAPER/live/authorized runtime verification; Strategy Factory never executes/activates strategies.

---

## 2. Conformance test coverage

`backend/src/__tests__/canonical-strategy-matrix.spec.ts` (13 tests):
1. single-leg options
2. multi-leg options
3. ratio spread
4. iron condor / iron fly / butterfly
5. straddle / strangle
6. calendar / diagonal
7. dynamic strike selection (relative; FIXED_PRICE explicit strike; other advanced methods partial)
8. conditional entry/exit + conditional stop
9. adjustment capability gap (supported vs unsupported action)
10. parallel strategies + duplicate hash detection
11. dynamic parameters + over-cap lots rejection
12. versioning / deterministic hash
13. customer-wise canonical identity isolation (owner-bound/immutable ID pattern)

Existing supporting suites:
- `canonical-strategy.spec.ts` — envelope structure, deterministic hash, risk policy/governance, validation errors.
- `kuber-alpha-compat.spec.ts` — shared historical failure prevention rules + static compatibility.
- `contract-parity.spec.ts` — shared TS/C# contract vectors.
- `route-a-canonical-push.spec.ts` — mapping/ACK/refresh canonical identity immutability and owner binding.
- `route-a-signal-producer.spec.ts` / `route-a-source-intake.spec.ts` — owner/source eligibility and signal validation.

## 3. Boundary / coordination notes

- No Kuber Alpha, Middleware or Vega code/config/database was modified.
- No canonical contract/exporter behavior changed in this pass without signed agreement; the advanced dynamic-strike and adjustment-action findings are documented as gaps requiring Kuber owner coordination (or explicit contract change approval).
- SF never claims a capability is supported by Kuber runtime solely because SF can export it; classifications above reflect static compatibility checks only.
- PAPER/live flags remain OFF; Gate 4 remains NOT SIGNED; findings stay OPEN/PARTIAL until external evidence exists.
