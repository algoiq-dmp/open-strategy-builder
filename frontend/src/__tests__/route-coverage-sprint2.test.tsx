import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  params: { name: "100% NIFTY" } as Record<string, string>,
}));

vi.mock("next/navigation", () => ({
  useParams: () => mocks.params,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/strategy-factory/certification/reports/100%25%20NIFTY",
  useSearchParams: () => ({ get: () => null }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/strategy-factory/navbar", () => ({ StrategyFactoryNavbar: () => null }));
vi.mock("@/components/strategy-factory/footer", () => ({ StrategyFactoryFooter: () => null }));
vi.mock("@/components/strategy-factory/marketing-toc", () => ({ MarketingToc: () => null }));

import { useReportStore } from "@/stores/certification/report-store";
import ReportsListPage from "@/app/strategy-factory/certification/reports/page";
import ReportViewerPage from "@/app/strategy-factory/certification/reports/[name]/page";

afterEach(() => {
  cleanup();
  useReportStore.setState({ reports: {} });
});

const ROUTE_MODULES: Array<[string, string]> = [
  ["testing/[id]", "@/app/testing/[id]/page"],
  ["compiler/sessions/[id]", "@/app/compiler/sessions/[id]/page"],
  ["strategy-factory/certification", "@/app/strategy-factory/certification/page"],
  ["strategy-factory/certification/reports", "@/app/strategy-factory/certification/reports/page"],
  ["strategy-factory/certification/reports/[name]", "@/app/strategy-factory/certification/reports/[name]/page"],
  ["external-sources/[id]", "@/app/external-sources/[id]/page"],
  ["docs/[slug]", "@/app/docs/[slug]/page"],
  ["strategies/[id]/docs", "@/app/strategies/[id]/docs/page"],
  ["compiler/sessions", "@/app/compiler/sessions/page"],
  ["testing", "@/app/testing/page"],
  ["backtest", "@/app/backtest/page"],
  ["versions", "@/app/versions/page"],
  ["templates", "@/app/templates/page"],
  ["adjustments", "@/app/adjustments/page"],
  ["import", "@/app/import/page"],
  ["compare", "@/app/compare/page"],
  ["knowledge", "@/app/knowledge/page"],
];

describe("Sprint 2 route module coverage (17 priority routes/pages)", () => {
  it.each(ROUTE_MODULES)("route module %s loads with a default component export", async (_label, modulePath) => {
    const mod = await import(/* @vite-ignore */ modulePath);
    expect(typeof mod.default).toBe("function");
  });

  it("certification reports list renders its empty state", () => {
    render(<ReportsListPage />);
    expect(screen.getByRole("heading", { name: "Certification Reports" })).toBeInTheDocument();
    expect(screen.getByText("No Reports Yet")).toBeInTheDocument();
  });

  it("report viewer handles percent/special-character report names without crashing", () => {
    mocks.params = { name: "100% NIFTY ₹" };
    render(<ReportViewerPage />);
    expect(screen.getByRole("heading", { name: "Report Not Found" })).toBeInTheDocument();
    expect(screen.getByText(/100% NIFTY ₹/)).toBeInTheDocument();
  });
});
