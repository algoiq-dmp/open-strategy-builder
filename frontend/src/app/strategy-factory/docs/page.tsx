import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { DocsExplorer } from "@/components/strategy-factory/docs-explorer";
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
      <main className="mx-auto max-w-[1440px] px-6 py-16 2xl:py-24">
        <div className="mb-10">
          <h1 className="text-4xl font-bold text-gray-900 md:text-5xl">Documentation</h1>
          <p className="mt-3 max-w-3xl text-lg leading-8 text-gray-600">
            Guides and references for building, testing, optimising and preparing strategies for handover. Search topics below, or open the in-app docs and detailed PDF guide.
          </p>
        </div>
        <BoundaryBanner className="mb-8" />
        <DocsExplorer sections={docSections} />
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
