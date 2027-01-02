import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  templateList: vi.fn(),
  libraryList: vi.fn(),
}));

vi.mock("@/services/backend-service", () => ({
  TemplateService: { list: mocks.templateList },
  LibraryService: { list: mocks.libraryList },
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: any) => <div data-testid="app-shell">{children}</div>,
}));

vi.mock("@/components/layout", () => ({
  PageHeader: ({ title, subtitle }: any) => (
    <header>
      <h1>{title}</h1>
      {subtitle ? <p>{subtitle}</p> : null}
    </header>
  ),
}));

vi.mock("@/components/ui/animated-page", () => ({
  AnimatedPage: ({ children }: any) => <div>{children}</div>,
  StaggerContainer: ({ children }: any) => <div>{children}</div>,
  StaggerItem: ({ children }: any) => <div>{children}</div>,
}));

import TemplatesPage from "@/app/templates/page";
import LibraryPage from "@/app/library/page";

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  mocks.templateList.mockReset();
  mocks.libraryList.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("P1-04 legacy templates & library pages (repaired contracts)", () => {
  it("renders legacy templates with real fields, no fake usage/rating and no click affordance", async () => {
    mocks.templateList.mockResolvedValue([
      {
        id: "tmpl-1",
        name: "Roll Short Leg Template",
        type: "Adjustment",
        description: "Roll the short leg on breakout",
        category: "Adjustment",
        market: null,
        complexity: null,
        usageCount: null,
        rating: null,
        author: null,
        enabled: true,
        action: "ROLL_SHORT_LEG",
        priority: 2,
        maxExecutions: 3,
      },
    ]);
    const { container } = renderWithQuery(<TemplatesPage />);
    await waitFor(() => expect(screen.getByText("Roll Short Leg Template")).toBeInTheDocument());
    expect(screen.getByText("Roll the short leg on breakout")).toBeInTheDocument();
    expect(screen.getByText(/Action: ROLL_SHORT_LEG/)).toBeInTheDocument();
    expect(screen.queryByText(/Used \d+ times/)).toBeNull();
    expect(screen.queryByText(/rating/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Manage Rule Templates" })).toHaveAttribute("href", "/rule-templates");
    const card = screen.getByTestId("legacy-template-card");
    expect(card.className).not.toContain("cursor-pointer");
    expect(container.querySelector(".cursor-pointer")).toBeNull();
  });

  it("shows an honest empty state for the legacy templates catalogue pointing to Rule Templates", async () => {
    mocks.templateList.mockResolvedValue([]);
    renderWithQuery(<TemplatesPage />);
    await waitFor(() => expect(screen.getByText("No legacy adjustment templates")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Open Rule Templates" })).toBeInTheDocument();
  });

  it("renders the strategy library array contract with actionable read-only cards", async () => {
    mocks.libraryList.mockResolvedValue([
      {
        id: "strat-1",
        name: "Ready Strategy",
        type: "Strategy",
        description: "A ready strategy",
        market: "NIFTY, BANKNIFTY",
        category: "EARNINGS",
        complexity: "MEDIUM",
        status: "READY",
        tags: ["weekly"],
      },
    ]);
    renderWithQuery(<LibraryPage />);
    await waitFor(() => expect(screen.getByText("Ready Strategy")).toBeInTheDocument());
    expect(screen.getByText("Market: NIFTY, BANKNIFTY")).toBeInTheDocument();
    expect(screen.getByText("EARNINGS")).toBeInTheDocument();
    expect(screen.getByText("MEDIUM")).toBeInTheDocument();
    const card = screen.getByTestId("library-item-card");
    expect(card).toHaveAttribute("href", "/strategies/strat-1/docs");
    expect(screen.getAllByText("1 Strategies").length).toBeGreaterThan(0);
  });

  it("renders the library error state instead of crashing when data is unavailable", async () => {
    mocks.libraryList.mockRejectedValue(new Error("API down"));
    renderWithQuery(<LibraryPage />);
    await waitFor(() => expect(screen.getByText("Library unavailable")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("guards non-array library payloads without runtime error", async () => {
    mocks.libraryList.mockResolvedValue({ strategies: [], templates: [] } as any);
    renderWithQuery(<LibraryPage />);
    await waitFor(() => expect(screen.getByText(/No READY or ACTIVE strategies found/)).toBeInTheDocument(), {
      timeout: 3000,
    });
  });
});
