import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { ApiReferenceExplorer } from "@/components/strategy-factory/api-reference-explorer";
import { Metadata } from "next";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
export const metadata: Metadata = {
  title: "API Documentation — Strategy Factory",
  description: "Complete API reference for Strategy Factory — REST APIs, WebSocket APIs, SDKs, and integration guides.",
};

const apiSections = [
  {
    title: "Authentication",
    endpoints: [
      { method: "POST", path: "/api/suraksha/auth/login", desc: "Authenticate and receive JWT token" },
      { method: "POST", path: "/api/suraksha/auth/refresh", desc: "Refresh access token" },
      { method: "POST", path: "/api/suraksha/auth/logout", desc: "Invalidate refresh token" },
    ],
  },
  {
    title: "Strategy Management",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/create", desc: "Create a new strategy" },
      { method: "GET", path: "/api/strategy-factory/list", desc: "List all strategies" },
      { method: "PUT", path: "/api/strategy-factory/{id}", desc: "Update strategy configuration" },
      { method: "DELETE", path: "/api/strategy-factory/{id}", desc: "Delete a strategy" },
      { method: "GET", path: "/api/strategy-factory/{id}/versions", desc: "Get version history" },
    ],
  },
  {
    title: "Backtesting",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/backtest", desc: "Run backtest" },
      { method: "GET", path: "/api/strategy-factory/backtest/{id}", desc: "Get backtest results" },
      { method: "POST", path: "/api/strategy-factory/walk-forward", desc: "Run walk-forward analysis" },
      { method: "POST", path: "/api/strategy-factory/monte-carlo", desc: "Run Monte Carlo simulation" },
    ],
  },
  {
    title: "Optimization",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/optimize", desc: "Run parameter optimization" },
      { method: "GET", path: "/api/strategy-factory/optimize/{id}", desc: "Get optimization results" },
      { method: "POST", path: "/api/strategy-factory/optimize/ai", desc: "AI-driven optimization" },
    ],
  },
  {
    title: "Deployment",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/deploy", desc: "Deploy strategy to DXCC" },
      { method: "GET", path: "/api/strategy-factory/deploy/{id}/status", desc: "Check deployment status" },
    ],
  },
  {
    title: "Portfolio",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/portfolio", desc: "Create portfolio" },
      { method: "GET", path: "/api/strategy-factory/portfolio/{id}", desc: "Get portfolio details" },
      { method: "POST", path: "/api/strategy-factory/portfolio/optimize", desc: "Optimize portfolio allocation" },
    ],
  },
  {
    title: "Reports",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/reports/backtest", desc: "Generate backtest report" },
      { method: "POST", path: "/api/strategy-factory/reports/performance", desc: "Generate performance report" },
      { method: "GET", path: "/api/strategy-factory/reports/{id}/download", desc: "Download report (PDF/Excel/HTML)" },
    ],
  },
  {
    title: "WebSocket APIs",
    endpoints: [
      { method: "WS", path: "/ws/market-data", desc: "Real-time market data stream" },
      { method: "WS", path: "/ws/strategy/{id}", desc: "Live strategy performance stream" },
      { method: "WS", path: "/ws/portfolio/{id}", desc: "Portfolio updates stream" },
    ],
  },
];

const sdks = [
  { language: "Python", install: "pip install algoiq-strategy-factory", docs: "/strategy-factory/docs" },
  { language: "JavaScript", install: "npm install @algoiq/strategy-factory", docs: "/strategy-factory/docs" },
  { language: "Java", install: "maven: com.algoiq:strategy-factory:1.0.0", docs: "/strategy-factory/docs" },
  { language: "C#", install: "dotnet add package AlgoIQ.StrategyFactory", docs: "/strategy-factory/docs" },
];

export default function ApiPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-[1440px] px-6 py-16 2xl:py-24">
        <div className="mb-10">
          <h1 className="text-4xl font-bold text-gray-900 md:text-5xl">API Documentation</h1>
          <p className="mt-3 max-w-3xl text-lg leading-8 text-gray-600">
            Reference for Strategy Factory REST and streaming endpoints, authentication and SDK install commands. Use search, method chips and copy buttons to find the path you need.
          </p>
          <p className="mt-2 text-sm text-gray-500">
            {apiSections.reduce((sum, s) => sum + s.endpoints.length, 0)} documented endpoints across {apiSections.length} areas · operator and service authentication are distinct
          </p>
        </div>

        <BoundaryBanner className="mb-8" />

        <ApiReferenceExplorer sections={apiSections} sdks={sdks} />

        <div className="mt-10 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-600">
          Looking for interactive endpoints? Swagger is development-only and disabled on the local LAN runtime. Use the endpoint list above and the{" "}
          <a href="/strategy-factory/docs" className="text-blue-600 hover:underline">documentation hub</a> for request examples and troubleshooting.
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
