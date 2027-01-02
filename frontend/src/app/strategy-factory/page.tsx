"use client";

import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { HeroSection } from "@/components/strategy-factory/hero-section";
import { AnimatedKpis } from "@/components/strategy-factory/animated-kpis";
import { FeatureCards } from "@/components/strategy-factory/feature-cards";
import { LifecycleWorkflow } from "@/components/strategy-factory/lifecycle-workflow";
import { EcosystemTopology } from "@/components/strategy-factory/ecosystem-topology";
import { AiAsk } from "@/components/strategy-factory/ai-ask";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { ecosystemProducts } from "@/data/strategy-factory/products";
import { motion } from "framer-motion";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Beaker,
  BookOpen,
  Bot,
  CheckSquare,
  Code2,
  Download,
  FileText,
  Gauge,
  GitBranch,
  Globe,
  Layers,
  Lightbulb,
  MessageSquare,
  Rocket,
  Shield,
  Terminal,
  TrendingUp,
  Zap,
} from "lucide-react";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { useAuth } from "@/lib/auth-context";
const aboutHighlights = [
  {
    icon: Zap,
    title: "AI-Powered",
    description: "Generate complete strategies from natural language using enterprise LLMs with RAG knowledge retrieval.",
  },
  {
    icon: BarChart3,
    title: "Institutional Backtesting",
    description: "Tick-level, OHLC, Greeks replay, and event-driven backtesting with realistic slippage and commission models.",
  },
  {
    icon: GitBranch,
    title: "Visual Rule Builder",
    description: "Drag-and-drop decision trees for complex trading logic — no coding required.",
  },
  {
    icon: Shield,
    title: "Enterprise Risk Controls",
    description: "Integrated with Kavach risk management for exposure monitoring, circuit breakers, and compliance.",
  },
  {
    icon: Layers,
    title: "Portfolio Optimization",
    description: "Multi-strategy portfolio construction with correlation analysis and capital allocation.",
  },
  {
    icon: Rocket,
    title: "One-Click Deployment",
    description: "Deploy validated strategies to DXCC → Kuber Alpha → Vega OMS → Broker in minutes.",
  },
];

const quickLinks = [
  { href: "/strategy-factory/docs", icon: BookOpen, label: "Documentation", desc: "Complete platform documentation" },
  { href: "/strategy-factory/guidelines", icon: Lightbulb, label: "Guidelines", desc: "Strategy creation best practices" },
  { href: "/strategy-factory/execution", icon: TrendingUp, label: "Live Execution", desc: "Certify → DXCC → Kuber Alpha" },
  { href: "/strategy-factory/certification", icon: Shield, label: "Certification", desc: "12-phase release process" },
  { href: "/strategy-factory/api", icon: Code2, label: "API Reference", desc: "REST & WebSocket APIs" },
  { href: "/strategy-factory/faq", icon: MessageSquare, label: "FAQ", desc: "50+ frequently asked questions" },
  { href: "/strategy-factory/troubleshooting", icon: Zap, label: "Troubleshooting", desc: "30 guides with solutions" },
  { href: "/strategy-factory/architecture", icon: Layers, label: "Architecture", desc: "System design & topology" },
];

export default function StrategyFactoryPage() {
  const { isAuthenticated } = useAuth();
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />

      <main>
        <HeroSection />
        <section id="boundary" className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
          <BoundaryBanner compact />
        </section>
        <AnimatedKpis />

        {/* About Section */}
        <section id="about" className="scroll-mt-20 py-16 2xl:py-24 px-6 max-w-[1440px] mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              What is Strategy Factory?
            </h2>
            <p className="text-lg text-gray-600 max-w-3xl mx-auto leading-relaxed">
              Strategy Factory is the <strong>Enterprise Algorithmic Strategy Development Platform</strong> of the
              Algo IQ Ecosystem. It provides a complete lifecycle for professional strategy development — from
              AI-assisted creation, backtesting and validation, and preparation for handoff to Kuber Alpha. Execution and any paper or live trading remain in Kuber Alpha.
              Strategy Factory bridges quantitative research with institutional execution.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {aboutHighlights.map((item, i) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="bg-white border border-gray-100 rounded-2xl p-6 hover:shadow-lg hover:border-gray-200 transition-all duration-300 group"
              >
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                  <item.icon className="w-6 h-6 text-blue-600" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">{item.title}</h3>
                <p className="text-gray-600 text-sm leading-relaxed">{item.description}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <FeatureCards />

        {/* Testing Gateway Section */}
        <section className="py-16 2xl:py-24 bg-gradient-to-b from-amber-50/50 to-white">
          <div className="max-w-[1440px] mx-auto px-6">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-100 text-amber-700 text-sm font-medium mb-4">
                <Beaker className="w-4 h-4" /> MANDATORY GATEWAY
              </div>
              <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
                No Strategy Goes Live Without Testing
              </h2>
              <p className="text-lg text-gray-600 max-w-3xl mx-auto">
                Every strategy must pass 6 rigorous testing phases before certification. 
                Historical backtesting, walk-forward analysis, Monte Carlo simulation, scenario testing 
                and UAT test cases. Trading validation (paper/live) and execution belong to Kuber Alpha.
              </p>
            </motion.div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { step: 1, label: "Backtest", sub: "2y History", icon: BarChart3 },
                { step: 2, label: "Walk-Forward", sub: "3 Windows", icon: TrendingUp },
                { step: 3, label: "Monte Carlo", sub: "1000 Runs", icon: Zap },
                { step: 4, label: "Scenarios", sub: "15 Markets", icon: Globe },
                { step: 5, label: "Kuber Alpha Handoff", sub: "Readiness", icon: FileText },
                { step: 6, label: "UAT", sub: "102 Tests", icon: CheckSquare },
              ].map((item, i) => (
                <motion.div
                  key={item.step}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.08 }}
                  className="bg-white border border-gray-100 rounded-2xl p-5 text-center hover:shadow-md hover:border-amber-200 transition-all group"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
                    <item.icon className="w-5 h-5 text-amber-600" />
                  </div>
                  <div className="text-xs font-bold text-amber-600 mb-1">STEP {item.step}</div>
                  <div className="font-semibold text-gray-900 text-sm">{item.label}</div>
                  <div className="text-xs text-gray-400">{item.sub}</div>
                </motion.div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 mt-10">
              <Link
                href="/strategy-factory/testing"
                className="px-6 py-3 bg-amber-600 text-white font-semibold rounded-xl hover:bg-amber-700 transition-colors flex items-center gap-2 shadow-lg shadow-amber-200"
              >
                <Beaker className="w-5 h-5" /> Explore Testing Hub
              </Link>
              <Link
                href="/strategy-factory/certification"
                className="px-6 py-3 bg-white border border-gray-200 text-gray-700 font-medium rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
              >
                <Shield className="w-5 h-5" /> Certification →
              </Link>
            </div>
          </div>
        </section>

        <LifecycleWorkflow />
        <EcosystemTopology />

        {/* Quick Links Section */}
        <section className="py-16 2xl:py-24 bg-gray-50">
          <div className="max-w-[1440px] mx-auto px-6">
            <motion.h2
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-3xl md:text-4xl font-bold text-gray-900 text-center mb-12"
            >
              Explore Strategy Factory
            </motion.h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {quickLinks.map((link, i) => (
                <motion.div
                  key={link.label}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                >
                  <Link
                    href={link.href}
                    className="block bg-white border border-gray-100 rounded-2xl p-6 hover:shadow-lg hover:border-gray-200 transition-all duration-300 group h-full"
                  >
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <link.icon className="w-5 h-5 text-blue-600" />
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
                      {link.label}
                      <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all" />
                    </h3>
                    <p className="text-base text-gray-600">{link.desc}</p>
                  </Link>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Strategy Guidelines Highlight */}
        <section className="py-16 2xl:py-24 px-6 max-w-[1440px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100 rounded-2xl p-8"
            >
              <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center mb-4">
                <Lightbulb className="w-6 h-6 text-white" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-3">Strategy Creation Guidelines</h2>
              <p className="text-gray-600 mb-6 leading-relaxed">
                Institutional-grade standards for building strategies. Learn design principles, risk management rules,
                entry/exit standards, position sizing formulas, and naming conventions.
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                {["2% Risk Rule", "3 Exit Types", "Walk-Forward", "No Martingale", "Greeks Limits", "Kill Switch"].map((tag) => (
                  <span key={tag} className="text-sm font-medium px-3 py-1 rounded-lg bg-white/80 text-blue-700 border border-blue-200">{tag}</span>
                ))}
              </div>
              <Link href="/strategy-factory/guidelines" className="inline-flex items-center gap-2 text-blue-600 font-semibold hover:text-blue-700">
                View All Guidelines <ArrowRight className="w-4 h-4" />
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="bg-gradient-to-br from-emerald-50 to-green-50 border border-emerald-100 rounded-2xl p-8"
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center mb-4">
                <TrendingUp className="w-6 h-6 text-white" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-3">Certify → DXCC → Kuber Alpha</h2>
              <p className="text-gray-600 mb-6 leading-relaxed">
                Move certified strategies to live execution. The 5-stage pipeline: Strategy Factory certification,
                DXCC compilation, Kuber Alpha capital allocation, Vega OMS order routing, and live monitoring.
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                {["Certify", "Compile", "Allocate", "Route", "Monitor"].map((tag) => (
                  <span key={tag} className="text-sm font-medium px-3 py-1 rounded-lg bg-white/80 text-emerald-700 border border-emerald-200">{tag}</span>
                ))}
              </div>
              <Link href="/strategy-factory/execution" className="inline-flex items-center gap-2 text-emerald-600 font-semibold hover:text-emerald-700">
                View Execution Pipeline <ArrowRight className="w-4 h-4" />
              </Link>
            </motion.div>
          </div>
        </section>

        {/* Ecosystem Products Grid */}
        <section className="py-16 2xl:py-24 px-6 max-w-[1440px] mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-12"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              The Algo IQ Ecosystem
            </h2>
            <p className="text-lg text-gray-600 max-w-2xl mx-auto">
              20+ enterprise products connected through Narad communication layer, secured by Suraksha,
              and authenticated with Universal SSO.
            </p>
          </motion.div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {ecosystemProducts.map((product, i) => (
              <motion.div
                key={product.id}
                initial={{ opacity: 0, scale: 0.95 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.03 }}
                className="bg-white border border-gray-100 rounded-xl p-4 hover:shadow-md hover:border-blue-200 transition-all duration-300 group cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-2">
                  <div
                    className={`w-2 h-2 rounded-full ${
                      product.status === "live"
                        ? "bg-green-500"
                        : product.status === "beta"
                          ? "bg-amber-500"
                          : "bg-gray-300"
                    }`}
                  />
                  <h4 className="font-semibold text-sm text-gray-900 group-hover:text-blue-600 transition-colors">
                    {product.name}
                  </h4>
                </div>
                <p className="text-sm text-gray-500 leading-relaxed">{product.tagline}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Complete Platform Features */}
        <section className="scroll-mt-20 py-16 2xl:py-24 px-6 max-w-[1440px] mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Everything You Need to Build, Test & Deploy
            </h2>
            <p className="text-lg text-gray-600 max-w-3xl mx-auto">
              A comprehensive platform covering the entire strategy lifecycle — from AI-assisted ideation
              through institutional-grade testing, certification, and live deployment.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: Bot,
                title: "AI Strategy Builder",
                desc: "Generate strategies from natural language using enterprise LLMs",
                href: "/strategy-factory/docs",
                grad: "from-blue-50 to-cyan-50",
                iconClr: "text-blue-600",
              },
              {
                icon: Layers,
                title: "10-Step Builder",
                desc: "Family → Legs → Entry → Strike → Hedge → Adjust → Risk → Exit → Journal → Outputs",
                href: "/builder?new=1",
                grad: "from-indigo-50 to-purple-50",
                iconClr: "text-indigo-600",
              },
              {
                icon: BarChart3,
                title: "Historical Backtesting",
                desc: "2+ years data, 1-min bars, walk-forward, Monte Carlo",
                href: "/strategy-factory/testing/backtest",
                grad: "from-emerald-50 to-green-50",
                iconClr: "text-emerald-600",
              },
              {
                icon: Beaker,
                title: "Strategy Validation Lab",
                desc: "564 live validation tests across 12 modules with full evidence capture",
                href: "/strategy-factory/testing/svl",
                grad: "from-amber-50 to-orange-50",
                iconClr: "text-amber-600",
              },
              {
                icon: FileText,
                title: "Kuber Alpha Validation",
                desc: "Validation guidance only — paper/live trading validation is owned by Kuber Alpha",
                href: "/strategy-factory/testing/paper-trading",
                grad: "from-rose-50 to-pink-50",
                iconClr: "text-rose-600",
              },
              {
                icon: CheckSquare,
                title: "UAT Testing",
                desc: "102 structured test cases across 12 categories with evidence",
                href: "/strategy-factory/testing/uat",
                grad: "from-teal-50 to-emerald-50",
                iconClr: "text-teal-600",
              },
              {
                icon: Shield,
                title: "Certification",
                desc: "12-phase process with 18 documents per strategy",
                href: "/strategy-factory/certification",
                grad: "from-violet-50 to-fuchsia-50",
                iconClr: "text-violet-600",
              },
              {
                icon: Gauge,
                title: "Go-Live Gate",
                desc: "13 mandatory approvals before production deployment",
                href: "/strategy-factory/certification",
                grad: "from-sky-50 to-blue-50",
                iconClr: "text-sky-600",
              },
              {
                icon: Terminal,
                title: "DXCC Compilation",
                desc: "Strategy DNA validation → ExecutionObject generation",
                href: "/strategy-factory/execution",
                grad: "from-slate-50 to-gray-50",
                iconClr: "text-gray-600",
              },
              {
                icon: Rocket,
                title: "Kuber Alpha Execution",
                desc: "Capital allocation, risk pre-check, order generation",
                href: "/strategy-factory/execution",
                grad: "from-orange-50 to-red-50",
                iconClr: "text-orange-600",
              },
              {
                icon: BookOpen,
                title: "Knowledge Base",
                desc: "66+ entries across 7 categories with AI-synced content",
                href: "/knowledge",
                grad: "from-green-50 to-teal-50",
                iconClr: "text-green-600",
              },
              {
                icon: Code2,
                title: "API Reference",
                desc: "65 endpoints across 11 modules with Swagger docs",
                href: "/strategy-factory/api",
                grad: "from-purple-50 to-violet-50",
                iconClr: "text-purple-600",
              },
              {
                icon: Lightbulb,
                title: "Strategy Guidelines",
                desc: "23 institutional rules + 7 common mistakes",
                href: "/strategy-factory/guidelines",
                grad: "from-yellow-50 to-amber-50",
                iconClr: "text-yellow-600",
              },
              {
                icon: AlertTriangle,
                title: "Troubleshooting",
                desc: "30 guided solutions with symptoms, root cause, resolution",
                href: "/strategy-factory/troubleshooting",
                grad: "from-red-50 to-rose-50",
                iconClr: "text-red-600",
              },
              {
                icon: MessageSquare,
                title: "FAQ",
                desc: "50+ frequently asked questions across 10 categories",
                href: "/strategy-factory/faq",
                grad: "from-blue-50 to-indigo-50",
                iconClr: "text-blue-600",
              },
              {
                icon: Download,
                title: "Reports & Export",
                desc: "18-file ZIP per strategy, Save to reports, Download MD",
                href: "/strategy-factory/certification/reports",
                grad: "from-lime-50 to-green-50",
                iconClr: "text-lime-600",
              },
            ].map((item, i) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                className="bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-lg hover:border-gray-200 transition-all duration-300 group flex flex-col"
              >
                <div
                  className={`w-10 h-10 rounded-xl bg-gradient-to-br ${item.grad} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}
                >
                  <item.icon className={`w-5 h-5 ${item.iconClr}`} />
                </div>
                <h3 className="text-sm font-semibold text-gray-900 mb-1.5">{item.title}</h3>
                <p className="text-sm text-gray-500 leading-relaxed mb-4 flex-1">{item.desc}</p>
                <Link
                  href={item.href}
                  className="text-sm font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 group/link"
                >
                  Learn More
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/link:translate-x-0.5" />
                </Link>
              </motion.div>
            ))}
          </div>
        </section>

        <div className="scroll-mt-20">
          <AiAsk />
        </div>

        {/* CTA Banner */}
        <section className="py-16 2xl:py-24 bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-700">
          <div className="max-w-4xl mx-auto px-6 text-center">
            <motion.h2
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-3xl md:text-5xl font-bold text-white mb-6"
            >
              Ready to Build Your Next Strategy?
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="text-lg text-blue-100 mb-8 max-w-2xl mx-auto"
            >
              Design, test and prepare strategies in Strategy Factory, then hand validated definitions to Kuber Alpha. Execution, orders and live monitoring stay in Kuber Alpha; Gate 4 remains unsigned.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.2 }}
              className="flex flex-wrap gap-4 justify-center"
            >
              <Link
                href={isAuthenticated ? "/dashboard" : "/login"}
                className="rounded-xl bg-white px-8 py-3 font-semibold text-blue-700 shadow-lg transition-colors hover:bg-gray-100"
              >
                {isAuthenticated ? "Open Workspace" : "Sign in to Strategy Factory"}
              </Link>
              <Link
                href="/strategy-factory/docs"
                className="rounded-xl border border-white/20 bg-white/10 px-8 py-3 font-semibold text-white transition-colors hover:bg-white/20"
              >
                View Documentation
              </Link>
              <a
                href="/help/Strategy-Factory-Detailed-Help-Guide.pdf"
                download
                className="rounded-xl border border-white/20 bg-transparent px-8 py-3 font-semibold text-white transition-colors hover:bg-white/10"
              >
                Offline Help PDF
              </a>
            </motion.div>
          </div>
        </section>
      </main>

      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
