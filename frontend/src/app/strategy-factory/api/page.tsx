import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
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
    title: "Paper Trading & Deployment",
    endpoints: [
      { method: "POST", path: "/api/strategy-factory/paper-trade", desc: "Start paper trading" },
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

const methodColors: Record<string, string> = {
  GET: "bg-green-100 text-green-700",
  POST: "bg-blue-100 text-blue-700",
  PUT: "bg-amber-100 text-amber-700",
  DELETE: "bg-red-100 text-red-700",
  WS: "bg-purple-100 text-purple-700",
};

export default function ApiPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-[1440px] mx-auto px-6 py-16 2xl:py-24">
        <div className="mb-16">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">API Documentation</h1>
          <p className="text-xl text-gray-600 max-w-3xl">
            Complete API reference for Strategy Factory — REST APIs, WebSocket streaming, authentication,
            and SDKs for Python, JavaScript, Java, and C#.
          </p>
        </div>

        {/* SDKs */}
        <section className="mb-16">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">SDKs & Libraries</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {sdks.map((sdk) => (
              <div key={sdk.language} className="bg-gray-50 border border-gray-100 rounded-xl p-5">
                <h3 className="font-semibold text-gray-900 mb-2">{sdk.language}</h3>
                <code className="text-xs bg-gray-200 text-gray-700 px-2 py-1 rounded block mb-3 break-all">
                  {sdk.install}
                </code>
                <a href={sdk.docs} className="text-sm text-blue-600 hover:text-blue-700 font-medium">
                  Documentation →
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* Endpoints */}
        {apiSections.map((section) => (
          <section key={section.title} className="mb-12">
            <h2 className="text-xl font-bold text-gray-900 mb-4">{section.title}</h2>
            <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
              {section.endpoints.map((ep, i) => (
                <div
                  key={ep.path}
                  className={`flex items-center gap-4 px-6 py-4 ${
                    i < section.endpoints.length - 1 ? "border-b border-gray-50" : ""
                  }`}
                >
                  <span
                    className={`text-xs font-bold px-2 py-1 rounded-md ${methodColors[ep.method] || "bg-gray-100 text-gray-600"} min-w-[52px] text-center`}
                  >
                    {ep.method}
                  </span>
                  <code className="text-sm text-gray-800 font-mono">{ep.path}</code>
                  <span className="text-sm text-gray-500 ml-auto">{ep.desc}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
