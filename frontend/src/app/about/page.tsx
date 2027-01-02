"use client";

import React from "react";
import Link from "next/link";
import {
  FadeInUp,
  FadeInLeft,
  FadeInRight,
  StaggerScrollContainer,
  GlowCard,
  HoverScale,
} from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { HelpTrigger } from "@/components/help";
import { BrandLogo, BrandMark } from "@/components/brand";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { PrintButton } from "@/components/strategy-factory/print-button";

const steps = [
  {
    num: "01",
    title: "Strategy Family",
    subtitle: "Choose your foundation",
    desc: "Select from 12 strategy families — Short Straddle, Long Straddle, Short Strangle, Long Strangle, Iron Condor, Iron Fly, Butterfly, Calendar Spread, Ratio Spread, Diagonal Spread, Custom Multi-Leg, or start from scratch with Custom. Each family comes with default legs, risk profiles, and market assumptions. The platform pre-configures legs, strike methods, and expiry preferences based on your selection, giving you a head start. Name your strategy, set the risk profile (Low/Medium/High/Extreme), define the objective (Income/Growth/Hedge/Speculation/Arbitrage), and tag it for organization. The AI Suggest button can recommend optimal configurations based on your family choice.",
    features: [
      "12 pre-built strategy families with auto-configured legs",
      "AI-powered strategy suggestion engine",
      "Risk profile calibration (4 levels)",
      "Objective alignment (5 categories)",
    ],
  },
  {
    num: "02",
    title: "Leg Builder",
    subtitle: "Configure your option legs",
    desc: "The Universal Leg Builder gives you complete control over every option leg in your strategy. Add unlimited legs with per-leg configuration for action (BUY/SELL), side (CE/PE), strike method (ATM/OTM/ITM/FIXED_PRICE), strike distance/offset, expiry (Weekly/Monthly/Quarterly), quantity, and lot ratio. Each leg can independently enable hedging, adjustments, independent stops, and independent exits. Legs are drag-and-drop reorderable for intuitive organization. The Leg Relationship Engine lets you define how legs interact — Symmetrical, Mirrored, Equal Premium, Equal Delta, Equal Theta, Target Credit/Risk, or AI Balanced. The Width Configuration adds 8 width types (Fixed, Percentage, Delta, IV, Premium, Expected Move, ATR, AI Optimized) to manage spread widths dynamically.",
    features: [
      "Unlimited legs with full per-leg parameter control",
      "Drag-and-drop reordering with DnD Kit",
      "10 leg relationship types for inter-leg logic",
      "8 width configuration strategies",
      "Per-leg independent stop, exit, hedge, and adjustment toggles",
    ],
  },
  {
    num: "03",
    title: "Entry Rules",
    subtitle: "Visual rule-based entry engine",
    desc: "Build sophisticated entry conditions using a visual, tree-based rule builder. Rules are organized hierarchically with AND/OR/NOT operators supporting unlimited nesting depth. Choose from 7 entry categories: Price (current, open, high, low, close with cross detection), Time (market time, day of week, days to expiry), Premium (option premium, premium percentage, IV percentile), Greeks (delta, gamma, theta, vega), Probability, Indicators (RSI, EMA, SMA, MACD, Bollinger Bands with cross detection), and Volatility (IV, HV, IV/HV ratio, ATR). Each rule node supports type-appropriate operators and values. The visual tree shows the entire logic structure at a glance.",
    features: [
      "Tree-based visual rule builder with unlimited nesting",
      "7 categories with 30+ technical indicators and fields",
      "AND/OR/NOT operators for complex logic trees",
      "Cross-detection operators (CROSSES_ABOVE, CROSSES_BELOW)",
      "Real-time validation of rule completeness",
    ],
  },
  {
    num: "04",
    title: "Strike Selection",
    subtitle: "Intelligent strike positioning",
    desc: "Configure how strikes are selected for your strategy with 10 strike methods: At-the-Money (ATM), In-the-Money (ITM), Out-of-the-Money (OTM), Delta-based, Premium-based, Expected Move, Probability of Touch, Fixed Price, Target Credit, and AI Selection. Each method comes with its own parameter set — offset distance for ATM/OTM/ITM, target delta value, premium amount, probability threshold, or fixed strike price. Enable Dynamic Recalculation to automatically adjust strikes as the underlying moves. Per-leg strike configuration allows individual legs to use different strike methods within the same strategy, giving you maximum flexibility for complex multi-leg positions.",
    features: [
      "10 strike selection methods including AI-powered",
      "Per-leg independent strike method configuration",
      "Dynamic recalculation for adaptive strike placement",
      "Delta, premium, probability, and expected move targeting",
    ],
  },
  {
    num: "05",
    title: "Hedge Configuration",
    subtitle: "Risk mitigation framework",
    desc: "Protect your strategy with 10 hedge types: No Hedge, Wing Hedge (fixed OTM wing), Leg-Wise Hedge (individual leg protection), Delta Hedge (delta-neutral targeting), Gamma Hedge, Premium Hedge, Expected Move Hedge, Portfolio Hedge, Dynamic Hedge (adaptive adjustment), and AI Hedge (machine learning optimized). Configure hedge distance as a percentage, premium allocation, lot sizing, and auto-replacement rules. Each leg can independently enable or disable hedging, allowing selective protection of high-risk legs. The hedge engine integrates with the adjustment system for coordinated risk management.",
    features: [
      "10 hedge types from simple to AI-optimized",
      "Per-leg hedge enable/disable with independent configuration",
      "Auto-replacement for rolled or adjusted hedges",
      "Integration with adjustment triggers for dynamic hedging",
    ],
  },
  {
    num: "06",
    title: "Adjustment Studio",
    subtitle: "Dynamic position management",
    desc: "The Adjustment Studio is a powerful engine for defining automated position adjustments. Create unlimited adjustment templates triggered by market conditions, time decay, volatility changes, or P&L thresholds. Choose from 10 adjustment types: Price-based, Delta Neutral, Gamma Neutral, Premium-based, Time-based, Leg-specific, Roll logic, Re-hedge, Expiry-based, and AI-recommended. Each adjustment targets specific legs or the entire portfolio using 10 targeting modes (Individual Leg, Selected Legs, All Calls, All Puts, Highest Delta, Lowest Premium, Hedge Legs, Sell Legs, Buy Legs, Entire Portfolio). Adjustments are prioritized, have configurable max executions and cooling periods, and support dependency chains for complex multi-step adjustment sequences.",
    features: [
      "10 adjustment types with full parameter control",
      "10 targeting modes for precise application",
      "Priority-based execution with dependency chains",
      "Cooling periods, max execution limits, and re-arm logic",
      "Drag-and-drop reordering for execution sequence",
    ],
  },
  {
    num: "07",
    title: "Risk Rules",
    subtitle: "Comprehensive risk controls",
    desc: "Three integrated risk management systems: Stop Loss, Position Sizing, and Portfolio Rules. The Stop Loss system supports 7+ types including Combined Premium, Per-Leg, Fixed Points, Percentage, Volatility-Based, Adaptive, and Custom — with trailing stops, emergency stops, and time-based stops. Position Sizing offers unit-based (Lots/Contracts/Premium) sizing with configurable min/max lots, confidence-based multipliers, and hard position limits. Portfolio Rules enforce maximum exposure limits across margin, delta, vega, gamma, theta, trade count, and correlation — with a circuit breaker that can disable the strategy on breach. These three systems work together to maintain risk within predefined parameters automatically.",
    features: [
      "7 stop loss types with adaptive and trailing variants",
      "Confidence-based position sizing with hard limits",
      "Portfolio-level Greek exposure limits and circuit breakers",
      "Emergency stop and time-based stop protection",
    ],
  },
  {
    num: "08",
    title: "Exit Rules",
    subtitle: "Strategic exit planning",
    desc: "Define how and when your strategy exits positions with 9 exit types: Target Points, Target Percentage, Premium-based, Theta Capture (exit after time decay target), IV Crush (exit after volatility collapse), Time-based, Trailing Exit, Partial Exit (multi-level profit booking), and AI Exit. Configure exit targets, percentages, trailing activation distances, and partial exit ladders with multiple profit-taking levels. Per-leg independent exits allow individual legs to exit at different times or conditions while other legs remain active. The system supports complex exit sequences where partial exits can be combined with trailing stops on remaining positions.",
    features: [
      "9 exit types including trailing, partial, and AI",
      "Per-leg independent exit configuration",
      "Multi-level partial exit ladders with percentage/target pairs",
      "Theta capture and IV crush specific exit strategies",
    ],
  },
  {
    num: "09",
    title: "Trade Journal",
    subtitle: "Automated trade documentation",
    desc: "Configure a comprehensive trade journal template that auto-captures every aspect of your trades. 11 data capture toggles control what information is recorded: Market Snapshot, Greeks, Premium, Strikes, Entry Details, Adjustments, Exit Details, P&L, Execution Cost, Slippage, and Margin. 4 feature toggles enable AI-generated analysis notes, operator notes, lessons learned, and auto-journaling of adjustment events. The journal integrates with the strategy package generator to produce a standardized trade journal Markdown template that can be used by traders, risk managers, and compliance teams.",
    features: [
      "11 data capture categories for comprehensive trade records",
      "AI-powered auto-analysis and notes generation",
      "Adjustment event auto-journaling",
      "Standardized Markdown template output",
    ],
  },
  {
    num: "10",
    title: "Strategy Generator",
    subtitle: "Production-ready output",
    desc: "The final step generates a complete, portable Strategy Package — 17 files including 13 Markdown documents, 3 JSON configuration files, and a README. Outputs include: Strategy Definition Document, Developer Logic (pseudocode), Trade Plan, Strategy State Machine, Flow Diagram, Strategy JSON, Strategy DNA (cryptographic hash for integrity verification), Trade Journal Template, Configuration Summary, and Developer Checklist. Export in 4 variants: Complete Package (Markdown + JSON), Docs Only, JSON Only, or Knowledge Base Only. The package is fully self-contained and portable — copy it between environments or rebuild your strategy from scratch if the database is lost. The Strategy Compiler can read any package to produce a validated Execution Object for live deployment.",
    features: [
      "17-file complete strategy package (Markdown + JSON + DNA)",
      "4 export variants for different use cases",
      "Cryptographic DNA hash for integrity verification",
      "Full ZIP export with organized folder structure",
      "Strategy Compiler for validated execution objects",
    ],
  },
];

const integrations = [
  { label: "Strategy Families", value: "12" },
  { label: "Configuration Fields", value: "200+" },
  { label: "Rule Combinations", value: "10K+" },
  { label: "Export File Types", value: "17" },
  { label: "Adjustment Types", value: "10" },
  { label: "Exit Strategies", value: "9" },
];

export default function AboutPage() {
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
          <span className="text-xs text-muted-foreground hidden sm:inline">About</span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Link href="/">
            <span className="text-sm text-muted-foreground hover:text-foreground transition-colors">Home</span>
          </Link>
          <Link href="/guidelines">
            <span className="text-sm text-muted-foreground hover:text-foreground transition-colors">Guidelines</span>
          </Link>
          <Link href="/dashboard">
            <span className="ml-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Dashboard</span>
          </Link>
          <Link href="/login">
            <span className="ml-2 text-sm text-muted-foreground hover:text-foreground transition-colors">Sign In</span>
          </Link>
        </div>
      </nav>

      <section className="relative overflow-hidden pt-20 pb-12 sm:pt-28 sm:pb-16">
        <div className="absolute inset-0 bg-radial-glow opacity-60" />
        <div className="container relative">
          <FadeInUp>
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs text-primary mb-6">
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse-slow" />
                Product Overview v2.0
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                  About{" "}
                  <span className="gradient-text">Strategy Factory</span>
                </h1>
                <HelpTrigger topicId="about" />
              </div>
              <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
                A no-code platform for designing, documenting and preparing institutional-grade options strategies for handover to Kuber Alpha — one 10-step wizard and one portable package format.
              </p>
              <details className="mx-auto mt-3 max-w-2xl text-left text-sm text-muted-foreground">
                <summary className="cursor-pointer text-center text-primary hover:underline">More about the platform</summary>
                <p className="mt-2 leading-relaxed">
                  The Open Strategy Factory replaces spreadsheets, manual documentation and fragmented tools with a unified
                  10-step wizard, automated package generation and a portable strategy format. Strategy preparation and
                  validation live here; activation, trading execution and order management belong exclusively to Kuber Alpha.
                </p>
              </details>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs" data-testid="about-actions">
                <PrintButton label="Print / PDF" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted" />
                <Link href="/docs" className="rounded-lg border border-border bg-background px-3 py-1.5 font-medium hover:bg-muted">Documentation</Link>
                <Link href="/strategy-factory/faq" className="rounded-lg border border-border bg-background px-3 py-1.5 font-medium hover:bg-muted">FAQ</Link>
                <Link href="/strategy-factory/troubleshooting" className="rounded-lg border border-border bg-background px-3 py-1.5 font-medium hover:bg-muted">Troubleshooting</Link>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Updated 02 Jan 2027 · v2.0</p>
            </div>
          </FadeInUp>
        </div>
      </section>

      <section className="pb-2">
        <div className="container max-w-4xl">
          <BoundaryBanner compact className="mb-4" />
          <nav aria-label="On this page" data-testid="about-toc" className="sticky top-14 z-30 flex flex-wrap items-center gap-1 rounded-xl border border-border/60 bg-background/95 p-2 text-xs backdrop-blur">
            <span className="px-1 font-semibold text-muted-foreground">On this page:</span>
            {[
              { id: "about-why", label: "Why Strategy Factory" },
              { id: "about-workflow", label: "How it works" },
              { id: "about-architecture", label: "Architecture" },
              { id: "about-start", label: "Get started" },
            ].map((item) => (
              <a key={item.id} href={`#${item.id}`} className="rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-6">
        <div className="container">
          <StaggerScrollContainer>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
              {integrations.map((stat) => (
                <GlowCard key={stat.label} color="gold">
                  <div className="p-2.5 text-center">
                    <p className="text-base font-bold font-mono gradient-text sm:text-lg">{stat.value}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                </GlowCard>
              ))}
            </div>
          </StaggerScrollContainer>
        </div>
      </section>

      <section id="about-why" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-10">
              <h2 className="text-xl font-bold sm:text-2xl">
                Why <span className="gradient-text-blue">Strategy Factory?</span>
              </h2>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <GlowCard color="primary">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">No-Code Strategy Design</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Design complex multi-leg options strategies through a visual 10-step wizard.
                    No programming required — configure every parameter through intuitive forms,
                    dropdowns, and drag-and-drop interfaces. From simple straddles to complex
                    multi-leg diagonals, everything is built visually.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="green">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Portable Strategy Packages</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Every strategy is a self-contained folder of 17 files (Markdown + JSON + DNA).
                    Copy it between environments, share it with colleagues, or archive it for
                    compliance. The Strategy Package is the single source of truth — the database
                    stores only metadata for search, versioning, and audit.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="primary">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">AI-Powered Assistance</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Built-in LLM integration suggests strategy names, descriptions, risk profiles,
                    leg configurations, entry rules, and risk rules. The AI analyzes your family
                    selection and market assumptions to recommend optimal parameters, reducing
                    design time from hours to minutes.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="gold">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Institutional-Grade Documentation</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Every strategy generates 13 Markdown documents written for both humans and AI.
                    Strategy definitions, developer logic (pseudocode), trade plans, state machines,
                    risk reports, and compliance documentation — all auto-generated and ready for
                    audit, review, or handoff to execution teams.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="primary">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Cryptographic Integrity</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Every strategy generates a unique DNA signature with a cryptographic hash of
                    all configuration parameters. When a package is imported or compiled, the hash
                    is verified to detect modifications, tampering, or version drift. This ensures
                    that what was designed is exactly what gets deployed.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="green">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Full Audit Trail</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Every save appends a version entry to the Knowledge Base with timestamp,
                    changes, and the complete strategy snapshot. The version history supports
                    rollback, comparison, and approval workflows. Every design decision is
                    tracked and attributable.
                  </p>
                </div>
              </GlowCard>
            </div>
          </div>
        </div>
      </section>

      <section id="about-workflow" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-10">
              <h2 className="text-xl font-bold sm:text-2xl">
                The <span className="gradient-text-blue">10-Step</span> Wizard
              </h2>
              <p className="mt-1.5 text-xs text-muted-foreground">
                A guided, step-by-step process from concept to deployable strategy
              </p>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl space-y-6">
            {steps.map((step, i) => (
              <SlideUp key={step.num} delay={i * 80}>
                <div className="group relative rounded-xl border border-border/50 bg-[hsl(var(--surface))] backdrop-blur-sm p-5 hover:border-primary/20 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-mono text-xs font-bold">
                      {step.num}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <h3 className="text-sm font-semibold">{step.title}</h3>
                        <span className="text-xs text-muted-foreground">—</span>
                        <span className="text-xs text-muted-foreground">{step.subtitle}</span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed mb-2">{step.desc}</p>
                      <div className="grid gap-1 sm:grid-cols-2">
                        {step.features.map((f) => (
                          <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="h-1 w-1 rounded-full bg-primary shrink-0" />
                            {f}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </SlideUp>
            ))}
          </div>
        </div>
      </section>

      <section id="about-architecture" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="mx-auto max-w-2xl text-center mb-10">
              <h2 className="text-xl font-bold sm:text-2xl">
                Platform <span className="gradient-text-blue">Architecture</span>
              </h2>
            </div>
          </FadeInUp>
          <div className="mx-auto max-w-4xl">
            <div className="grid gap-3 sm:grid-cols-3">
              <GlowCard color="primary">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Frontend</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Next.js 15 + React 19 + TypeScript. Zustand stores with persist middleware.
                    Framer Motion animations. DnD Kit for drag-and-drop. Responsive design with
                    Tailwind CSS. Server-side rendering with dynamic imports for performance.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="green">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Backend</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    NestJS + Prisma ORM + PostgreSQL. JWT authentication with passport. 6 modules
                    covering strategies, templates, library, versions, adjustments, and validation.
                    Backend services expose DTO-validated API endpoints; unavailable data renders an explicit unavailable state instead of placeholder values.
                  </p>
                </div>
              </GlowCard>
              <GlowCard color="gold">
                <div className="p-4">
                  <h3 className="text-base font-semibold mb-1.5">Package System</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    18-file strategy package generator producing 13 Markdown documents + 3 JSON
                    configs + 1 README + 1 Knowledge Base. ZIP export with 4 variants. Import
                    module validates ZIP structure, parses JSON, verifies DNA hash. Strategy
                    Compiler produces validated Execution Objects.
                  </p>
                </div>
              </GlowCard>
            </div>
          </div>
        </div>
      </section>

      <section id="about-start" className="scroll-mt-28 py-10 sm:py-14">
        <div className="container">
          <FadeInUp>
            <div className="relative mx-auto max-w-2xl overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-primary/5 to-background p-6 text-center sm:p-10">
              <div className="absolute inset-0 bg-grid-pattern-light opacity-30" />
              <div className="relative">
                <h2 className="text-xl font-bold sm:text-2xl">
                  Ready to build your{" "}
                  <span className="gradient-text">first strategy?</span>
                </h2>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Start with a Short Straddle template — 2 legs, default risk rules,
                  and a generated strategy package in under 60 seconds. No sign-up required.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link href="/builder?new=1">
                    <span className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                      Launch Builder
                    </span>
                  </Link>
                  <Link href="/guidelines">
                    <span className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-accent">
                      View Guidelines
                    </span>
                  </Link>
                  <Link href="/login">
                    <span className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-accent">
                      Sign in
                    </span>
                  </Link>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Saving drafts requires a signed-in account with author access. Building never activates a strategy or sends orders.</p>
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
              <Link href="/guidelines">Guidelines</Link>
              <Link href="/docs">Docs</Link>
              <Link href="/strategy-factory/faq">FAQ</Link>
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
