# Session Context

## Current Focus: OSF Refactoring (Sprint 18.5) — Refactoring IVSB → Options Strategy Factory

### Completed This Session
- Full institutional audit (Steps 1–15) — sprint scored **45%, FAILED** (no frontend-backend connectivity, no auth, no LLM, no tests, no seed script, no save/load)
- Read all existing code: 12 page routes, 14 step components, sidebar/topbar/menu-data, strategy store, auth context, types, backend controllers/services, Prisma schema
- **Updated `src/types/index.ts`** with OSF types: `OptionLeg`, `StrategyFamily` (12 families), `StrategyFamilyDefinition`, `TemplateLeg`, `LegRelationship` (10 types), `WidthConfig` (8 types), `AdjustmentTarget` (11 targets), updated `StrategyDNA` with new component fields, updated `Strategy` interface with `legs`, `legRelationship`, `widthConfig`
- **Updated strategy store** (`strategy-store.ts`) with legs array, family selection, template loading, leg CRUD, leg relationship, width config
- **Created `src/lib/strategy-families.ts`** — template system with 12 families (Short Straddle, Long Straddle, Short Strangle, Long Strangle, Custom, Iron Fly, Iron Condor, Butterfly, Calendar, Ratio Spread, Diagonal, Custom Multi-Leg) with `getDefaultLegsForFamily()` auto-generation
- **Created `FamilyStep`** — Strategy Family Selection UI (replaces old Step 1). Grid of family cards with icons, badges, leg previews, auto-leg generation on selection. Includes strategy details (name, description, risk profile, objective, version)
- **Created `LegBuilderStep`** — Universal Leg Builder (new Step 2). Full CRUD for unlimited legs. Each leg row: side (CE/PE), action (BUY/SELL), strike method (ATM/OTM/ITM/FIXED_PRICE), offset, expiry, quantity, lot ratio, hedge toggle, adjustment toggle, independent stop/exit flags
- **Created `LegRelationshipStep`** — Leg Relationship Engine + Width Management. 10 relationship types (Independent, Symmetrical, Asymmetrical, Mirrored, Equal Premium/Delta/Theta, Target Credit/Risk, AI Balanced). 8 width types (Fixed, Percentage, Delta, IV, Premium, Expected Move, ATR, AI)
- **Created `RiskRulesStep`** — Merged Stop Loss + Position Sizing + Portfolio Rules (replaces old Steps 7, 9, 11). Single unified risk page
- **Updated `menu-data.ts`** — 10-step wizard: Strategy Family → Leg Builder → Entry Rules → Strike → Hedge → Adjustments → Risk Rules → Exit → Trade Journal → Strategy Generator
- **Updated `wizard-sidebar.tsx`** — "Step X of 10", new step labels, "layers" icon for Leg Builder
- **Updated builder `page.tsx`** — new step component mapping (FamilyStep, LegBuilderStep, RiskRulesStep, JournalStep, OutputsStep)
- **Fixed all type errors**: `AdjustmentTemplate` (target/targetLegIds), `HedgeType` (FIXED/OTM → WING/LEG_WISE), `Badge` variant (danger→destructive), `StopType`/`PositionUnit` string union casting, `StrategyDNA.components` (added family/legs/legRelationship/widthConfig), `StrategyInfo.category` → objective
- **Frontend build passes with zero errors** (12 routes, all static)

### Architecture
- **OSF 10-Step Flow**: Strategy Family → Universal Leg Builder → Entry Rules → Strike Rules → Hedge Rules → Adjustment Studio → Risk Rules → Exit Rules → Trade Journal → Strategy Generator
- **Strategy Family** auto-generates default legs (Short Straddle → 2 legs: Sell ATM CE + Sell ATM PE). User can freely modify all legs
- **Leg Builder** supports unlimited legs, per-leg strike/expiry/quantity/lot-ratio/hedge/adjustment/independent-stop/independent-exit
- **Template System** in `src/lib/strategy-families.ts`; 4 families currently supported (Short/Long Straddle, Short/Long Strangle, Custom), 8 more marked "Soon"
- **Risk Rules** merges Stop Loss (6 types incl. Per Leg/Adaptive/Volatility), Position Sizing (Lots/Contracts/Premium units, confidence multiplier), and Portfolio Rules (max margin/delta/gamma/vega/theta, circuit breaker)
- **Old step components** (strategy-info-step, market-step, eligibility-step, position-step, stoploss-step, portfolio-step, validation-step) still exist in codebase for backward compat but no longer part of wizard flow
- **Leg Relationship** engine is standalone component for now; will be embedded into Leg Builder in next iteration

### Key Conventions
- Import from barrel `@/components/ui` for UI components
- Direct import `@/components/ui/animated-page` for AnimatedPage, StaggerContainer, StaggerItem, ScaleIn, HoverScale
- Strategy store in `src/stores/strategy-store.ts` — zustand with all CRUD for legs + family + relationship + width
- Types in `src/types/index.ts` — single source of truth for all OSF types
- Strategy families in `src/lib/strategy-families.ts` — template definitions + auto-generation utilities

### Next Steps
1. Complete strike, hedge, adjustment, exit step enhancements for per-leg targeting (ADJUSTMENT_TARGET integration)
2. Update backend Prisma schema (StrategyLeg, LegRelationshipTemplate, WidthConfigTemplate models)
3. Update backend controllers/services for leg CRUD + family endpoints
4. Rename branding IVSB → OSF across all files (sidebar, topbar, package.json, docs)
5. Backend build verification + db migration
6. Dev server runtime verification
7. Lazy loading heavy step components
8. Keyboard nav / accessibility audit
9. Unit tests for validation engine & output generators
10. Sprint 19: E2E integration testing

### Critical Context
- Frontend build passes with zero errors (12 routes, all static)
- Backend NestJS compiles cleanly with 6 modules + Prisma schema (9 models)
- The audit found the project at 45% completion — major gaps remain: no frontend-backend connectivity, no auth/login, no LLM, no tests, no seed script, no Super Admin (ALGOIQ/301105), no save/load mechanism
- All old step components retained in codebase for reference and backward compat during migration
- Change request mandates zero data loss for existing Straddle strategies during migration

### Relevant Files
- `frontend/src/types/index.ts` — All OSF types (OptionLeg, StrategyFamily, etc.)
- `frontend/src/stores/strategy-store.ts` — Strategy state with legs + family + CRUD
- `frontend/src/lib/strategy-families.ts` — Template definitions and leg auto-generation
- `frontend/src/components/builder/steps/family-step.tsx` — Family selection (Step 1)
- `frontend/src/components/builder/steps/leg-builder-step.tsx` — Universal Leg Builder (Step 2)
- `frontend/src/components/builder/steps/leg-relationship-step.tsx` — Leg Relationship + Width (sub-component)
- `frontend/src/components/builder/steps/risk-rules-step.tsx` — Merged Risk Rules (Step 7)
- `frontend/src/lib/menu-data.ts` — 10-step wizard definition
- `frontend/src/components/builder/wizard-sidebar.tsx` — Updated sidebar
- `frontend/src/app/builder/page.tsx` — Builder page with new step mapping
- `backend/prisma/schema.prisma` — Must add StrategyLeg, LegRelationshipTemplate, WidthConfigTemplate
- `backend/src/modules/strategies/strategies.controller.ts` — Must add leg CRUD + family endpoints
- `backend/src/modules/templates/templates.module.ts` — Must add family template endpoints
