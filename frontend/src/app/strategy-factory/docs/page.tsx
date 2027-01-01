import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { Metadata } from "next";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
export const metadata: Metadata = {
  title: "Documentation — Strategy Factory",
  description: "Complete documentation for Strategy Factory — the Enterprise AI Strategy Development Platform.",
};

const docSections = [
  {
    title: "Getting Started",
    items: [
      "Platform Overview",
      "Quick Start Guide",
      "Login & Authentication",
      "Navigation & Layout",
      "User Roles & Permissions",
    ],
  },
  {
    title: "Strategy Creation",
    items: [
      "AI Strategy Builder",
      "Visual Rule Builder",
      "Indicator Library",
      "Entry Engine Configuration",
      "Exit Engine Configuration",
      "Position Sizing Methods",
      "Risk Rules Setup",
    ],
  },
  {
    title: "Backtesting & Validation",
    items: [
      "Backtesting Engine",
      "Historical Data Configuration",
      "Walk Forward Analysis",
      "Monte Carlo Simulation",
      "Out-of-Sample Validation",
      "Performance Metrics Guide",
    ],
  },
  {
    title: "Optimization",
    items: [
      "Parameter Optimization",
      "Genetic Algorithm Tuning",
      "Grid Search Optimization",
      "AI-Driven Optimization",
      "Avoiding Overfitting",
      "Optimization Best Practices",
    ],
  },
  {
    title: "Validation & Deployment",
    items: [
      "Kuber Alpha Validation Handoff",
      "Canonical Definition Sync",
      "Deployment to DXCC",
      "Kuber Alpha Allocation",
      "Vega OMS Routing",
      "Live Monitoring & Alerts",
    ],
  },
  {
    title: "Advanced Topics",
    items: [
      "Multi-Strategy Portfolios",
      "Correlation Analysis",
      "Custom Indicator Creation",
      "API Integration Guide",
      "Strategy Version Control",
      "Performance Optimization",
    ],
  },
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-[1440px] mx-auto px-6 py-16 2xl:py-24">
        <div className="mb-16">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">Documentation</h1>
          <p className="text-xl text-gray-600 max-w-3xl">
            Complete guides and references for building, testing, optimizing, and deploying algorithmic
            trading strategies with Strategy Factory.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {docSections.map((section) => (
            <div key={section.title} className="bg-white border border-gray-100 rounded-2xl p-6 hover:shadow-lg transition-all">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">{section.title}</h2>
              <ul className="space-y-2">
                {section.items.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-base text-gray-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
