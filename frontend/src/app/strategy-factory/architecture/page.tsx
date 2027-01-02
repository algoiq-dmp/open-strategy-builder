import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { ArchitectureExplorer } from "@/components/strategy-factory/architecture-explorer";
import { Metadata } from "next";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
export const metadata: Metadata = {
  title: "Architecture Explorer — Strategy Factory",
  description: "Explore the complete architecture of Strategy Factory and the Algo IQ Ecosystem.",
};

const architectureLayers = [
  {
    title: "High-Level Architecture",
    description: "Strategy Factory sits at the core of the Algo IQ Ecosystem, receiving enriched market data from Lakshmi, AI insights from Manthan, and deploying validated strategies through DXCC, Kuber Alpha, and Vega OMS.",
    items: [
      { label: "Data Pipeline", desc: "Extranet → Ganesh → Lakshmi → Strategy Factory" },
      { label: "AI Pipeline", desc: "Manthan → AI Agents → Strategy Factory → Backtesting" },
      { label: "Deployment Pipeline", desc: "Strategy Factory → DXCC → Kuber Alpha → Vega → Broker" },
      { label: "Security Layer", desc: "Suraksha (Auth) → Rakshak (Compliance) → Kavach (Risk)" },
      { label: "Communication", desc: "Narad inter-service messaging and event streaming" },
    ],
  },
  {
    title: "Strategy Pipeline Architecture",
    description: "The core strategy development pipeline from ideation through live trading execution.",
    items: [
      { label: "Ideation", desc: "Natural language input, templates, AI suggestions" },
      { label: "Rule Construction", desc: "Visual rule builder, decision trees, nested conditions" },
      { label: "Indicator Configuration", desc: "Technical indicators, Greeks, IV, market breadth" },
      { label: "Risk Rules", desc: "Position sizing, stop loss, drawdown limits, correlation checks" },
      { label: "Backtesting", desc: "Historical replay, tick/OHLC data, Monte Carlo simulation" },
      { label: "Optimization", desc: "Parameter sweeps, genetic algorithms, AI optimization" },
      { label: "Validation", desc: "Walk-forward analysis, out-of-sample testing" },
      { label: "Kuber Alpha Validation", desc: "Trading validation is owned by Kuber Alpha — not Strategy Factory" },
      { label: "DXCC Compilation", desc: "Strategy DNA integrity, execution object generation" },
      { label: "Allocation", desc: "Kuber Alpha portfolio allocation and capital management" },
      { label: "Execution", desc: "Vega OMS order routing to broker APIs" },
      { label: "Live Trading", desc: "Real-time position monitoring, P&L, risk alerts" },
    ],
  },
  {
    title: "Deployment Architecture",
    description: "The infrastructure and deployment topology for production environments.",
    items: [
      { label: "Containerization", desc: "Docker multi-stage builds, Alpine Linux, non-root users" },
      { label: "Orchestration", desc: "Docker Compose for single-node, Kuber nestes-ready for multi-node" },
      { label: "Reverse Proxy", desc: "Nginx with SSL termination, gzip, rate limiting" },
      { label: "Database", desc: "PostgreSQL 17 with connection pooling, automated backups" },
      { label: "Caching", desc: "Redis 7 for session management, market data caching" },
      { label: "Monitoring", desc: "Prometheus + Grafana + Loki + cAdvisor + Node Exporter" },
      { label: "CI/CD", desc: "GitHub Actions — audit → lint → test → build → scan → deploy" },
      { label: "Process Management", desc: "PM2 cluster mode, auto-restart, log rotation" },
    ],
  },
  {
    title: "Scaling Architecture",
    description: "How Strategy Factory scales horizontally to handle increasing strategy volumes.",
    items: [
      { label: "Stateless Backend", desc: "NestJS services are stateless — scale horizontally via PM2 cluster" },
      { label: "Database Scaling", desc: "Connection pooling (20 connections), read replicas (future)" },
      { label: "Cache Layer", desc: "Redis reduces database load for frequently accessed data" },
      { label: "Async Processing", desc: "Backtests and optimizations run as background jobs" },
      { label: "Load Balancing", desc: "Nginx upstream with multiple backend instances" },
      { label: "CDN", desc: "Static assets served via Nginx with cache headers" },
    ],
  },
];

export default function ArchitecturePage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-[1440px] px-6 py-16 2xl:py-24">
        <div className="mb-10">
          <h1 className="text-4xl font-bold text-gray-900 md:text-5xl">Architecture Explorer</h1>
          <p className="mt-3 max-w-3xl text-lg leading-8 text-gray-600">
            Explore the ecosystem topology, strategy pipeline, deployment topology and scaling patterns. Use search to filter components and collapse layers you do not need.
          </p>
        </div>
        <BoundaryBanner className="mb-8" />
        <ArchitectureExplorer layers={architectureLayers} />

        <section className="mt-16 scroll-mt-24">
          <h2 className="mb-2 text-2xl font-bold text-gray-900">Disaster Recovery</h2>
          <p className="mb-8 text-gray-600">
            Reference backup, recovery and high-availability practices for the platform deployment.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-gray-100 bg-white p-5">
              <h3 className="mb-2 font-semibold text-gray-900">Backup Strategy</h3>
              <ul className="space-y-1 text-sm text-gray-600">
                <li>• Daily database backups at 2 AM</li>
                <li>• 30-day retention policy</li>
                <li>• S3 remote storage (optional)</li>
                <li>• Integrity verification on each backup</li>
              </ul>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5">
              <h3 className="mb-2 font-semibold text-gray-900">Recovery Objectives</h3>
              <ul className="space-y-1 text-sm text-gray-600">
                <li>• RTO: 1 hour (manual deploy from backup)</li>
                <li>• RPO: 24 hours (daily backup cadence)</li>
                <li>• Restore tested monthly</li>
              </ul>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5">
              <h3 className="mb-2 font-semibold text-gray-900">High Availability</h3>
              <ul className="space-y-1 text-sm text-gray-600">
                <li>• PM2 cluster mode (2+ instances)</li>
                <li>• Docker restart: unless-stopped</li>
                <li>• Health checks on all services</li>
                <li>• Auto-restart on failure</li>
              </ul>
            </div>
          </div>
        </section>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
