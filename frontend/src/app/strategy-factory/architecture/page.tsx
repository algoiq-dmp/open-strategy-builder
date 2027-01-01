import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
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
      <main className="max-w-[1440px] mx-auto px-6 py-16 2xl:py-24">
        <div className="mb-16">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">Architecture Explorer</h1>
          <p className="text-xl text-gray-600 max-w-3xl">
            Explore the complete architecture of Strategy Factory — from high-level ecosystem topology to
            low-level strategy pipeline, deployment infrastructure, and scaling patterns.
          </p>
        </div>

        <div className="space-y-20">
          {architectureLayers.map((layer) => (
            <section key={layer.title}>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{layer.title}</h2>
              <p className="text-gray-600 mb-8 leading-relaxed">{layer.description}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {layer.items.map((item) => (
                  <div
                    key={item.label}
                    className="bg-white border border-gray-100 rounded-xl p-5 hover:border-blue-200 hover:shadow-md transition-all"
                  >
                    <h3 className="font-semibold text-gray-900 text-sm mb-1">{item.label}</h3>
                    <p className="text-base text-gray-600 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {/* Disaster Recovery */}
          <section>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Disaster Recovery</h2>
            <p className="text-gray-600 mb-8">
              Strategy Factory implements comprehensive disaster recovery procedures to ensure business continuity.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white border border-gray-100 rounded-xl p-5">
                <h3 className="font-semibold text-gray-900 mb-2">Backup Strategy</h3>
                <ul className="text-base text-gray-600 space-y-1">
                  <li>• Daily database backups at 2 AM</li>
                  <li>• 30-day retention policy</li>
                  <li>• S3 remote storage (optional)</li>
                  <li>• Integrity verification on each backup</li>
                </ul>
              </div>
              <div className="bg-white border border-gray-100 rounded-xl p-5">
                <h3 className="font-semibold text-gray-900 mb-2">Recovery Objectives</h3>
                <ul className="text-base text-gray-600 space-y-1">
                  <li>• RTO: 1 hour (manual deploy from backup)</li>
                  <li>• RPO: 24 hours (daily backup cadence)</li>
                  <li>• Restore tested monthly</li>
                </ul>
              </div>
              <div className="bg-white border border-gray-100 rounded-xl p-5">
                <h3 className="font-semibold text-gray-900 mb-2">High Availability</h3>
                <ul className="text-base text-gray-600 space-y-1">
                  <li>• PM2 cluster mode (2+ instances)</li>
                  <li>• Docker restart: unless-stopped</li>
                  <li>• Health checks on all services</li>
                  <li>• Auto-restart on failure</li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
