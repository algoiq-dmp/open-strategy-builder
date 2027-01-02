"use client";

import React from "react";
import Link from "next/link";
import { FadeInUp, StaggerScrollContainer, GlowCard } from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { HelpTrigger } from "@/components/help";
import { BrandLogo, BrandMark } from "@/components/brand";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { PrintButton } from "@/components/strategy-factory/print-button";
import { CopyTextButton } from "@/components/strategy-factory/copy-button";

const families = [
  {
    name: "Short Straddle",
    legs: "Sell ATM Call + Sell ATM Put",
    desc: "A neutral volatility-selling strategy that profits when the underlying stays within the combined premium collected. Best in low-volatility, range-bound markets. High probability of profit but unlimited risk on either side. Requires active management and adjustment. Suitable for HIGH risk profiles with strong risk rules.",
    bestFor: ["Range-bound markets", "Low IV environments", "Theta decay capture", "Income generation"],
    risks: ["Unlimited loss potential on moves", "Requires active monitoring", "Vega-positive (hurts in IV expansion)"],
    setup: "Select SHORT_STRADDLE family. Both legs auto-configured. Set wide stop loss (150-200% of premium). Enable adjustments for delta-neutral rebalancing. Use THETA_CAPTURE or TARGET_PERCENT exit.",
  },
  {
    name: "Long Straddle",
    legs: "Buy ATM Call + Buy ATM Put",
    desc: "A directional volatility-buying strategy that profits from large moves in either direction. Maximum loss is limited to the premium paid. Best before known events (earnings, FOMC, RBI policy). Requires a move larger than the combined premium to break even.",
    bestFor: ["Event-driven trading", "High-volatility expectations", "Earnings announcements", "Policy decision days"],
    risks: ["Time decay works against you", "Requires large moves for profit", "Premium cost can be high"],
    setup: "Select LONG_STRADDLE family. Set TIME exit before expiry. Consider IV crush exit type. Use emergency stop to limit losses. Best used 1-7 days before events.",
  },
  {
    name: "Short Strangle",
    legs: "Sell OTM Call + Sell OTM Put",
    desc: "A wider version of the short straddle with strikes placed outside the expected move. Lower premium collected but wider profit zone. The most popular retail options strategy. Works well in range-bound markets with defined support/resistance levels.",
    bestFor: ["Range-bound markets with wide support/resistance", "High IV environments (premium selling)", "Weekly expiry income generation", "Indices with defined ranges"],
    risks: ["Unlimited risk on sharp moves", "Gap risk overnight", "Margin expansion during volatility"],
    setup: "Select SHORT_STRANGLE family. Default 1 strike OTM on both sides. Widen to 2-3 strikes in low IV. Add wing hedges to define risk. Use COMBINED_PREMIUM stop loss at 200% of credit.",
  },
  {
    name: "Long Strangle",
    legs: "Buy OTM Call + Buy OTM Put",
    desc: "A cheaper alternative to the long straddle with OTM strikes. Lower premium cost but requires an even larger move to profit. Suitable when expecting a breakout but uncertain of direction. Profitable when implied volatility expands.",
    bestFor: ["Breakout expectations", "Cheap volatility purchases", "Earnings with expected large moves", "Post-consolidation breakouts"],
    risks: ["Requires very large moves", "Time decay accelerates near expiry", "IV contraction hurts position"],
    setup: "Select LONG_STRANGLE family. Choose strikes 1-2 OTM. Buy during low IV periods. Exit at 50% of max profit or after event.",
  },
  {
    name: "Iron Condor",
    legs: "Bear Call Spread + Bull Put Spread",
    desc: "A defined-risk, range-bound strategy consisting of four legs: sell OTM put, buy further OTM put, sell OTM call, buy further OTM call. Maximum profit is the net credit received. Maximum loss is the spread width minus credit. The ideal strategy for range-bound markets with defined risk.",
    bestFor: ["Range-bound markets", "High IV environments (sell premium)", "Theta decay targeting", "Defined risk income generation"],
    risks: ["Limited profit potential", "Quick loss if breakout occurs", "Commission costs on 4 legs"],
    setup: "Build with 4 legs manually (IRON_CONDOR family). Sell strikes at expected move boundaries. Buy wings 1-2 strikes further out. Target credit: 20-33% of spread width. Exit at 50% max profit.",
  },
  {
    name: "Iron Fly",
    legs: "Bear Call + Bull Put at same strike",
    desc: "A defined-risk strategy that combines a bear call spread and bull put spread at the same strike (usually ATM). Tighter profit zone than Iron Condor but higher credit per width. Best for very tight range expectations near expiry.",
    bestFor: ["Low volatility near expiry", "Pin risk at strike", "Expected move very small", "High probability setups"],
    risks: ["Tight profit zone", "Pin risk at expiration", "Lower total credit than condor"],
    setup: "Build with IRON_FLY family (when supported). All strikes centered around ATM. Use tight stop loss (50% of credit). Best in last 1-2 weeks before expiry.",
  },
  {
    name: "Butterfly",
    legs: "Long ATM + Short OTM/ITM",
    desc: "A limited-risk, limited-profit strategy that profits when the underlying stays at the middle strike at expiration. The butterfly has the highest reward-to-risk ratio among standard strategies. Best for precise directional or range expectations.",
    bestFor: ["Precise price targets", "Low volatility environments", "Expiry week strategies", "High probability, high ROI setups"],
    risks: ["Very tight profit zone", "Time decay is neutral to positive", "Low probability of max profit"],
    setup: "Build with BUTTERFLY family (when supported). Center strikes at expected price. Use wider wings for higher probability. Exit at 50% of max profit.",
  },
  {
    name: "Calendar Spread",
    legs: "Same strike, different expiry",
    desc: "A strategy that sells a short-term option and buys a longer-term option at the same strike. Profits from time decay acceleration in the short leg while the long leg retains value. Neutral to slightly bullish/bearish depending on strike selection.",
    bestFor: ["Time decay capture", "Flat market expectations", "Lower volatility environments", "Rolling positions"],
    risks: ["Volatility changes affect both legs", "Assignment risk on short leg", "Commission costs on roll"],
    setup: "Build with CALENDAR family (when supported). Short leg: 1 week expiry. Long leg: 2-4 week expiry. Choose ATM for neutral, OTM for directional bias.",
  },
  {
    name: "Ratio Spread",
    legs: "Unequal leg quantities",
    desc: "An advanced strategy using unequal quantities of options at different strikes. Common example: sell 2 OTM calls, buy 1 ATM call (call ratio spread). Net credit received with defined risk on one side. Requires precise management.",
    bestFor: ["Directional bias with premium collection", "Advanced traders only", "Defined risk unbalanced positions", "High IV scenarios"],
    risks: ["Complex risk profile", "Unlimited risk on certain configurations", "Requires active management"],
    setup: "Build with RATIO_SPREAD family (when supported). Set unequal lot ratios (e.g., 2:1). Define emergency stop on the naked side. Use adjustments for dynamic hedging.",
  },
  {
    name: "Diagonal Spread",
    legs: "Different strikes + different expiries",
    desc: "An advanced strategy combining different strikes and different expirations. Common as a 'poor man's covered call' — buy a long-dated ITM call, sell short-dated OTM calls against it. Flexible and capital-efficient.",
    bestFor: ["Capital-efficient directional exposure", "Income with upside potential", "Rolling premium collection", "Bullish/bearish with time arbitrage"],
    risks: ["Complex position management", "Assignment risk on short leg", "Gap risk on long leg"],
    setup: "Build with DIAGONAL family (when supported). Long leg: 3-6 months out, ITM. Short leg: weekly or monthly, OTM. Roll short leg at 50% of max profit.",
  },
];

const stepGuidelines = [
  {
    step: "Step 1: Strategy Family",
    guidelines: [
      "Choose the family that matches your market outlook (bullish, bearish, neutral, volatile)",
      "Use AI Suggest to get recommendations based on your family selection",
      "NEVER skip naming your strategy — use descriptive names like \"NIFTY Weekly Short Strangle 1%\"",
      "Align risk profile with your intended position sizing: LOW = 1-2% capital at risk, EXTREME = 10%+",
      "Set objective to guide the adjustment engine's behavior: INCOME strategies should adjust differently than HEDGE strategies",
      "Add at least 2-3 tags for filtering and categorization (e.g., \"weekly\", \"index\", \"income\")",
      "The description should include: market, timeframe, expected move, and maximum risk tolerance",
    ],
  },
  {
    step: "Step 2: Leg Builder",
    guidelines: [
      "Start with family defaults, then customize legs for your specific view",
      "For CREDIT strategies (Short Straddle/Strangle): both legs SELL, collect premium as credit",
      "For DEBIT strategies (Long Straddle/Strangle/Long Call/Put): both legs BUY, pay premium as debit",
      "Use ATM strikes for maximum theta decay on short strategies",
      "Use OTM strikes (1-3) for defined-range strategies like strangles and condors",
      "Set QUANTITY based on position sizing rules — not arbitrary lot sizes",
      "Enable ADJUSTMENT_ALLOWED on legs you want the adjustment engine to modify",
      "Enable INDEPENDENT_STOP on high-risk legs that need individual protection",
      "Use LEG RELATIONSHIPS to enforce consistency: SYMMETRICAL for balanced wings, MIRROR for CE/PE pairs",
      "Configure WIDTH MANAGEMENT for spread strategies: IV-based or ATR-based widths adapt to market conditions",
    ],
  },
  {
    step: "Step 3: Entry Rules",
    guidelines: [
      "Always include at least one TIME-based rule to prevent early entry (e.g., time > 09:15)",
      "Use PRICE rules with CROSSES_ABOVE/BELOW for breakout entries rather than static comparisons",
      "Combine INDICATOR rules for confirmation: e.g., RSI oversold + price above EMA = long signal",
      "For mean-reversion strategies: use RSI > 70 for short entry, RSI < 30 for long entry",
      "For trend-following: use EMA crossovers + MACD confirmation",
      "Use IV/HV RATIO to enter short premium strategies when IV is high relative to historical",
      "Keep rule groups shallow (max 2-3 levels deep) for readability and easier debugging",
      "Test rules mentally: \"If price is X and RSI is Y and time is Z, should this strategy enter?\"",
    ],
  },
  {
    step: "Step 4: Strike Selection",
    guidelines: [
      "ATM is best for neutral strategies expecting minimal movement",
      "OTM strikes should be placed at or beyond the expected move for your timeframe",
      "DELTA-based strikes: target 0.15-0.25 delta for OTM wings, 0.40-0.60 for ATM",
      "PROBABILITY-based: use 70-80% probability of touch for short strategies",
      "Enable DYNAMIC RECALCULATION for strategies held more than 1 day — strikes adjust with price",
      "Use PER-LEG strike configuration when legs need different methods (e.g., OTM puts + ATM calls)",
      "PREMIUM-based strikes work well for income targets: select strikes that collect a specific premium amount",
    ],
  },
  {
    step: "Step 5: Hedge Configuration",
    guidelines: [
      "Add hedges to define-risk undefined-risk strategies (Short Straddle/Strangle)",
      "WING HEDGE: place 1-2 strikes further OTM than your short strikes for cheap protection",
      "DELTA HEDGE: maintain delta neutrality by adjusting hedge position dynamically",
      "Set AUTO REPLACEMENT ON for adjustment-intensive strategies",
      "For portfolio hedging: use index options (BANKNIFTY or NIFTY) as portfolio-level protection",
      "Hedge premium should be 10-20% of the premium collected for cost-effective protection",
      "Review hedge effectiveness weekly — IV changes can make hedges too expensive or too cheap",
    ],
  },
  {
    step: "Step 6: Adjustment Studio",
    guidelines: [
      "Create at least 2-3 adjustment templates per strategy for common scenarios",
      "PRICE adjustments: trigger when underlying moves X% against your position",
      "DELTA NEUTRAL adjustments: rebalance when portfolio delta exceeds threshold",
      "TIME adjustments: roll or adjust positions X days before expiry",
      "Set COOLING PERIOD of at least 30 minutes between adjustments to avoid over-trading",
      "Use MAX EXECUTIONS (3-5) to prevent infinite adjustment loops",
      "Target SELECTED_LEGS or ALL_CE/ALL_PE for precision, ENTIRE_PORTFOLIO for broad adjustments",
      "Priority 1 adjustments should be conservative (small changes), higher priorities can be aggressive",
      "Dependency chains: adjustment B depends on adjustment A completing — useful for staged exits",
    ],
  },
  {
    step: "Step 7: Risk Rules",
    guidelines: [
      "ALWAYS set a stop loss — even for strategies with defined risk",
      "COMBINED_PREMIUM stop at 200% of credit received is a common starting point",
      "ADAPTIVE stops adjust based on volatility — wider in high IV, tighter in low IV",
      "EMERGENCY stop = 1.5x your regular stop — a hard circuit breaker that overrides everything",
      "Position sizing: start with 1-2 lots, scale up only after 20+ trades of data",
      "CONFIDENCE multiplier: reduce position size when market conditions are unfavorable",
      "Set MAX DELTA and MAX VEGA limits to prevent Greek exposure from growing too large",
      "CIRCUIT BREAKER: set at 5-10% portfolio loss to disable the strategy automatically",
      "MAX CORRELATION: limit overlapping strategies that are correlated to the same underlying",
    ],
  },
  {
    step: "Step 8: Exit Rules",
    guidelines: [
      "TARGET_PERCENT at 25-50% of max profit is standard for credit strategies",
      "THETA CAPTURE: exit when 70-80% of theta decay is captured (usually by day 3-4 of weekly)",
      "IV CRUSH exit: close position immediately after expected event (earnings, news) for IV sellers",
      "TRAILING exit: activate after 50% of max profit is reached, trail by 25% of that",
      "PARTIAL exit: book 50% at 50% target, trail the rest — best for uncertain markets",
      "TIME exit: always have one — exit X hours before expiry or market close",
      "Per-leg independent exits: let winning legs run while cutting losing legs",
      "Combine exit types: e.g., TARGET_PERCENT as primary, TIME as backup, TRAILING as secondary",
    ],
  },
  {
    step: "Step 9: Trade Journal",
    guidelines: [
      "Enable all DATA CAPTURE toggles for maximum audit trail",
      "Auto-generate AI NOTES for objective post-trade analysis",
      "Enable LESSONS LEARNED — the most valuable section for improving your process",
      "AUTO-JOURNAL adjustments so every position change is recorded without manual effort",
      "Capture MARKET SNAPSHOT + GREEKS at entry for accurate performance attribution",
      "Review journal entries after every trade to refine your strategy parameters",
      "Use journal data to identify which step configurations produce the best risk-adjusted returns",
    ],
  },
  {
    step: "Step 10: Strategy Generator",
    guidelines: [
      "Generate the COMPLETE PACKAGE before deploying any strategy — it's your single source of truth",
      "Download DOCS ONLY for team review and compliance approval",
      "Export JSON ONLY for system integration and backtesting engines",
      "The STRATEGY DNA file is your integrity check — store it separately",
      "Use the Strategy Compiler to validate your package and produce an execution object",
      "Save the ZIP to your strategy library with the version number in the filename",
      "Share the package with your execution desk — they can rebuild the entire strategy without database access",
      "Import a package to verify it round-trips correctly: generate → export → import → re-compile",
    ],
  },
];

const combos = [
  {
    title: "Short Straddle + Price Adjustments + Delta Hedge",
    desc: "The classic premium-selling combo. Enter a short straddle at 1 standard deviation. Set a price adjustment triggered at 0.5% move to shift strikes. Add a delta hedge that activates when delta exceeds ±15. This combination keeps the position neutral while collecting premium. Best for high-IV indices like NIFTY and BANKNIFTY.",
    setup: "Family: SHORT_STRADDLE. Adjustments: PRICE type at 0.5%, shift ATM. Hedge: DELTA with rebalancing at 15 delta. Exit: THETA_CAPTURE at 70%.",
  },
  {
    title: "Iron Condor + IV Crush Exit + Time-Based Adjustments",
    desc: "Sell premium during high IV periods with a defined-risk iron condor. Enter when IV rank is above 50th percentile. The IV crush exit closes the position when IV collapses post-event. Time adjustments roll untested side closer to capture more premium if the market moves. Best for weekly expiry on indices.",
    setup: "Family: IRON_CONDOR (4 legs). Entry: IV > 50th percentile. Adjustments: TIME-based every 2 days, roll untested side. Exit: IV_CRUSH or TARGET_PERCENT at 50%.",
  },
  {
    title: "Long Straddle + Expected Move Strike + Trailing Exit",
    desc: "Buy an ATM straddle before major events. Set strikes at the expected move distance. Use a trailing exit to capture maximum movement while protecting profits. The adjustment studio can add a second straddle if the first leg breaches expected move. Best for binary events (FOMC, RBI, earnings).",
    setup: "Family: LONG_STRADDLE. Strike: EXPECTED_MOVE at 100%. Exit: TRAILING, activate at 50% profit, trail by 25%. Adjustments: LEG type to add positions on follow-through.",
  },
  {
    title: "Short Strangle + Wing Hedges + Adaptive Stops",
    desc: "Sell OTM strangles with cheap wing hedges to define risk. The adaptive stop adjusts based on IV — wider stops when IV is high, tighter when low. Wing hedges prevent catastrophic losses on gap moves. Best for consistent income on range-bound indices with occasional tail risk protection.",
    setup: "Family: SHORT_STRANGLE, strikes at 1.5 standard deviations. Hedge: WING at 2 strikes further. Stop: ADAPTIVE, 2x ATR. Exit: TARGET_PERCENT at 40% or TIME at 3 DTE.",
  },
  {
    title: "Butterfly + Probability Strike + Partial Exit",
    desc: "A precision play where you expect the underlying to land at a specific price. Use probability-based strikes with 60-70% probability of touch. The partial exit books profits at 50% and lets the rest run to max profit. Best for expiry-day plays on indices with known support/resistance levels.",
    setup: "Family: BUTTERFLY. Strike: PROBABILITY at 65%. Exit: PARTIAL: 50% at 50% profit, 50% runs. Risk: defined (spread width minus credit). Max profit when underlying lands exactly at middle strike.",
  },
  {
    title: "Calendar Spread + Theta Capture + Time Exit",
    desc: "Sell near-term premium against long-dated positions. The short leg benefites from accelerated theta decay in the last week. The long leg retains value. Roll the short leg weekly for consistent income. Best in low-volatility environments with stable price action.",
    setup: "Family: CALENDAR. Short leg: 1 week, ATM. Long leg: 4 weeks, ATM. Exit: THETA_CAPTURE at 80% of short leg decay. Roll: set adjustment to roll short leg weekly.",
  },
  {
    title: "Ratio Spread + Confidence Sizing + Emergency Stop",
    desc: "An advanced premium-selling strategy with a directional bias. Use confidence-based position sizing — full size when technicals align, reduced size when uncertain. The emergency stop is your hard limit. Best for experienced traders with a strong directional view.",
    setup: "Family: RATIO_SPREAD. Ratios: 2:1 or 3:2. Sizing: CONFIDENCE multiplier (1.0 when conditions favorable, 0.5 otherwise). Stop: EMERGENCY at 3x premium collected.",
  },
  {
    title: "AI-Balanced Multi-Leg + AI Entry + AI Exit",
    desc: "The full AI-assisted strategy. Use AI_BALANCED leg relationship to let the system optimize leg parameters. AI entry rules scan market conditions and enter when probability is favorable. AI exit manages position to maximize risk-adjusted returns. Best for traders who want a fully automated, system-optimized approach.",
    setup: "Family: any. Leg Relationship: AI_BALANCED. Entry: AI category with AI_SUGGESTED conditions. Exit: AI type. Adjustments: AI type for dynamic optimization.",
  },
];

const bestPractices = [
  {
    title: "Start Simple",
    desc: "Begin with 2-leg strategies (Short Straddle/Strangle) and master the workflow before adding complexity. A simple strategy with good risk management outperforms a complex strategy with poor execution.",
  },
  {
    title: "Validate Before Deploying",
    desc: "Run through all 10 steps and verify each is complete before generating the strategy package. The validation engine flags missing fields — never skip fixing validation errors.",
  },
  {
    title: "Use Version History",
    desc: "Every save creates a version. When iterating on a strategy, save frequently and use descriptive change notes. You can rollback to any previous version if a change doesn't work.",
  },
  {
    title: "Package Everything",
    desc: "Always generate a Complete Package before deploying. The Markdown docs are your compliance record, the JSON config is your machine-readable spec, and the DNA hash is your integrity check.",
  },
  {
    title: "Test Round-Trips",
    desc: "Export a package, import it back, and verify the imported strategy matches the original. This validates that your strategy is fully portable and recoverable without the database.",
  },
  {
    title: "Iterate Based on Journal Data",
    desc: "After each trade, review the journal. Which entry rules triggered? How did adjustments perform? Were exits well-timed? Use this data to refine your strategy parameters.",
  },
  {
    title: "Understand Your Greeks",
    desc: "Before deploying, understand the Greeks exposure of your strategy. High gamma? You need tight stops. High vega? IV crush is your friend. High theta? Time is on your side.",
  },
  {
    title: "Never Skip Stop Loss",
    desc: "Even defined-risk strategies benefit from stop losses. A stop loss at 2x the defined risk can protect against gap moves and black swan events that exceed your maximum loss assumptions.",
  },
  {
    title: "Match Expiry to Strategy Type",
    desc: "Premium selling: 1-7 DTE for high theta decay. Premium buying: 7-30 DTE for time to be right. Event trades: enter 1-2 days before, exit immediately after.",
  },
  {
    title: "Use Multiple Exit Types",
    desc: "Don't rely on a single exit. Combine a profit target with a time exit and a trailing stop. The first one to trigger wins — this ensures you always have a planned exit.",
  },
];

export default function GuidelinesPage() {
  return (
    <div className="min-h-screen bg-background">
      <nav className="fixed top-0 z-50 flex h-14 w-full items-center border-b border-border/50 bg-background/80 backdrop-blur-xl px-6">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="flex items-center transition-opacity hover:opacity-90"
            aria-label="ALGO Strategy Factory by ALGO IQ — home"
          >
            <BrandLogo size={30} showTagline={false} decorative />
          </Link>
          <span className="text-xs text-muted-foreground hidden sm:inline">Guidelines</span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Link href="/">
            <span className="text-sm text-muted-foreground hover:text-foreground transition-colors">Home</span>
          </Link>
          <Link href="/about">
            <span className="text-sm text-muted-foreground hover:text-foreground transition-colors">About</span>
          </Link>
          <Link href="/dashboard">
            <span className="ml-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Dashboard</span>
          </Link>
          <Link href="/login">
            <span className="ml-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Sign In</span>
          </Link>
        </div>
      </nav>

      <section className="relative overflow-hidden pt-20 pb-10 sm:pt-28 sm:pb-14">
        <div className="absolute inset-0 bg-radial-glow opacity-40" />
        <div className="container relative">
          <FadeInUp>
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs text-primary mb-6">
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse-slow" />
                Strategy Builder Guidelines
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                  Strategy Builder{" "}
                  <span className="gradient-text">Guidelines</span>
                </h1>
                <HelpTrigger topicId="guidelines" />
              </div>
              <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
                Guidance for designing options strategies: family combinations, 10-step best practices, risk management and handover preparation.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs" data-testid="guidelines-app-actions">
                <PrintButton label="Print / PDF" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted" />
                <CopyTextButton
                  text={[
                    "Strategy family combinations",
                    ...families.map((f) => `- ${f.name} (${f.legs}): ${f.setup}`),
                    "10-step best practices",
                    ...stepGuidelines.map((sg) => `- ${sg.step}: ${sg.guidelines[0]}`),
                    "General best practices",
                    ...bestPractices.map((bp, i) => `${i + 1}. ${bp.title}: ${bp.desc}`),
                  ].join("\n")}
                  label="Copy checklist"
                  ariaLabel="Copy strategy builder guidelines checklist"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                />
                <Link href="/builder?new=1" className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90">Open Builder</Link>
                <Link href="/strategy-factory/guidelines" className="rounded-lg border border-border bg-background px-3 py-1.5 font-medium hover:bg-muted">Marketing guidelines</Link>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Updated 02 Jan 2027 · applies to the Builder and the Strategy Bank</p>
            </div>
          </FadeInUp>
        </div>
      </section>

      <section className="pb-2">
        <div className="container max-w-4xl">
          <BoundaryBanner compact className="mb-3" />
          <nav aria-label="On this page" data-testid="guidelines-app-toc" className="sticky top-14 z-30 flex flex-wrap items-center gap-1 rounded-xl border border-border/60 bg-background/95 p-2 text-xs backdrop-blur">
            <span className="px-1 font-semibold text-muted-foreground">On this page:</span>
            {[
              { id: "guidelines-families", label: "Families" },
              { id: "guidelines-steps", label: "Step-by-step" },
              { id: "guidelines-combos", label: "Combinations" },
              { id: "guidelines-practices", label: "Best practices" },
              { id: "guidelines-apply", label: "Apply" },
            ].map((item) => (
              <a key={item.id} href={`#${item.id}`} className="rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                {item.label}
              </a>
            ))}
            <Link href="/strategy-factory/troubleshooting" className="ml-auto rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">Troubleshooting</Link>
          </nav>
        </div>
      </section>

      <section id="guidelines-families" className="scroll-mt-28 py-6 sm:py-10">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-8">
              <h2 className="text-xl font-bold sm:text-2xl">
                Strategy Family <span className="gradient-text-blue">Combinations</span>
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Understanding each strategy family and when to use it
              </p>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl space-y-4">
            {families.map((family, i) => (
              <SlideUp key={family.name} delay={i * 50}>
                <div className="rounded-xl border border-border/50 bg-[hsl(var(--surface))] backdrop-blur-sm p-4 hover:border-primary/20 transition-colors">
                  <div className="flex items-start gap-3 mb-2">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-mono text-xs font-bold">
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <div>
                      <h3 className="text-base font-semibold">{family.name}</h3>
                      <p className="text-xs font-mono text-primary/80">{family.legs}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-2">{family.desc}</p>
                  <div className="grid gap-2 sm:grid-cols-2 mb-2">
                    <div>
                      <p className="text-xs font-semibold text-market-bullish uppercase tracking-wider mb-1">Best For</p>
                      <div className="space-y-0.5">
                        {family.bestFor.map((b) => (
                          <div key={b} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="h-1 w-1 rounded-full bg-market-bullish shrink-0" />
                            {b}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-destructive uppercase tracking-wider mb-1">Risks</p>
                      <div className="space-y-0.5">
                        {family.risks.map((r) => (
                          <div key={r} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="h-1 w-1 rounded-full bg-destructive shrink-0" />
                            {r}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-2.5">
                    <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-0.5">Recommended Setup</p>
                    <p className="text-xs text-muted-foreground">{family.setup}</p>
                  </div>
                </div>
              </SlideUp>
            ))}
          </div>
        </div>
      </section>

      <section id="guidelines-steps" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-8">
              <h2 className="text-xl font-bold sm:text-2xl">
                Step-by-Step <span className="gradient-text-blue">Best Practices</span>
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Detailed guidance for each stage of the 10-step wizard
              </p>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl space-y-4">
            {stepGuidelines.map((sg, i) => (
              <SlideUp key={sg.step} delay={i * 50}>
                <div className="rounded-xl border border-border/50 bg-[hsl(var(--surface))] backdrop-blur-sm p-4 hover:border-primary/20 transition-colors">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-mono text-xs font-bold">
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <h3 className="text-base font-semibold">{sg.step}</h3>
                  </div>
                  <div className="space-y-1.5">
                    {sg.guidelines.map((g) => (
                      <div key={g} className="flex items-start gap-2 text-xs text-muted-foreground">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary/60 mt-1 shrink-0" />
                        <span className="leading-relaxed">{g}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </SlideUp>
            ))}
          </div>
        </div>
      </section>

      <section id="guidelines-combos" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-8">
              <h2 className="text-xl font-bold sm:text-2xl">
                Strategy <span className="gradient-text-blue">Combinations</span>
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Powerful cross-step combinations for real-world trading
              </p>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl space-y-3">
            {combos.map((combo, i) => (
              <SlideUp key={combo.title} delay={i * 50}>
                <GlowCard color={["primary", "green", "primary", "gold", "primary", "green", "primary", "gold"][i] as any}>
                  <div className="p-4">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary/10 text-xs font-mono font-bold text-primary">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <h3 className="text-base font-semibold">{combo.title}</h3>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed mb-2">{combo.desc}</p>
                    <div className="rounded-lg bg-muted/30 p-2.5">
                      <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-0.5">Configuration</p>
                      <p className="text-xs text-muted-foreground font-mono">{combo.setup}</p>
                    </div>
                  </div>
                </GlowCard>
              </SlideUp>
            ))}
          </div>
        </div>
      </section>

      <section id="guidelines-practices" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-8">
              <h2 className="text-xl font-bold sm:text-2xl">
                General <span className="gradient-text-blue">Best Practices</span>
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Time-tested principles for options strategy design
              </p>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl">
            <div className="grid gap-2 sm:grid-cols-2">
              {bestPractices.map((bp, i) => (
                <SlideUp key={bp.title} delay={i * 50}>
                  <GlowCard>
                    <div className="p-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <h3 className="text-base font-semibold">{bp.title}</h3>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{bp.desc}</p>
                    </div>
                  </GlowCard>
                </SlideUp>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="guidelines-apply" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="relative mx-auto max-w-2xl overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-primary/5 to-background p-6 text-center sm:p-10">
              <div className="absolute inset-0 bg-grid-pattern-light opacity-30" />
              <div className="relative">
                <h2 className="text-xl font-bold sm:text-2xl">
                  Ready to apply these{" "}
                  <span className="gradient-text">guidelines?</span>
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Open the Strategy Builder and put these principles into practice.
                  Start with a Short Straddle and work through each step.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link href="/builder?new=1">
                    <span className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                      Open Builder
                    </span>
                  </Link>
                  <Link href="/about">
                    <span className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-accent">
                      Learn More
                    </span>
                  </Link>
                  <Link href="/docs/builder-overview">
                    <span className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-accent">
                      Builder docs
                    </span>
                  </Link>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Builder guidance is a design aid; saving never activates a strategy or sends orders.</p>
              </div>
            </div>
          </FadeInUp>
        </div>
      </section>

      <footer className="border-t border-border/50 py-8">
        <div className="container">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-2">
              <BrandMark className="h-6 w-6" title="ALGO Strategy Factory" />
              <span className="text-xs text-muted-foreground">ALGO Strategy Factory — by ALGO IQ</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <Link href="/">Home</Link>
              <Link href="/about">About</Link>
              <Link href="/docs">Docs</Link>
              <Link href="/strategy-factory/guidelines">Marketing guidelines</Link>
              <span className="h-3 w-px bg-border" />
              <span>v2.0.0</span>
              <span className="h-3 w-px bg-border" />
              <span>&copy; {new Date().getFullYear()} ALGO Strategy Factory</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
