import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { createDefaultStrategy } from "@/lib/strategy-defaults";
import { toStrategyPayload } from "@/lib/strategy-mapper";

const mocks = vi.hoisted(() => ({
  getStrategy: vi.fn(),
  getKavachAdjustmentStatus: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "mst-04-nifty-iron-condor" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/api/strategies", () => ({
  getStrategy: mocks.getStrategy,
  getKavachAdjustmentStatus: mocks.getKavachAdjustmentStatus,
}));

// Docs page renders RiskGovernanceSummaryCard, which requires auth context + governance API.
vi.mock("@/lib/auth-context", () => {
  const auth = {
    user: { id: "test-user", name: "Test User", email: "test@example.com", role: "admin" },
    isAuthenticated: true,
    isLoading: false,
    hasRole: () => true,
    hasAccess: () => true,
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
  };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});

vi.mock("@/api/risk-governance", () => ({
  RiskGovernanceApi: {
    getStrategy: vi.fn(() => new Promise(() => {})),
    getPolicy: vi.fn(() => new Promise(() => {})),
  },
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return {
    ...actual,
    useToast: () => ({ addToast: vi.fn(), removeToast: vi.fn(), toasts: [] }),
  };
});

import StrategyDocsPage from "@/app/strategies/[id]/docs/page";

function loadSavedStrategyRow(): Record<string, unknown> {
  // Self-contained fixture so a clean checkout does not depend on untracked
  // local docs/master-testing strategy files.
  const source = createDefaultStrategy();
  source.id = "mst-04-nifty-iron-condor";
  source.info.name = "MST-04 NIFTY Iron Condor";
  source.status = "READY";
  const payload = toStrategyPayload(source, { includeStatus: true });
  return {
    id: source.id,
    ...payload,
    status: source.status,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    legs: payload.legs,
  };
}

const HASH = "sha256:abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

function unavailable() {
  return {
    available: false,
    reason: "KUBER_ALPHA_UNREACHABLE",
    detail: "connect ECONNREFUSED 127.0.0.1:5002",
  };
}

function availablePayload() {
  return {
    strategyId: "mst-04-nifty-iron-condor",
    version: "1.0.2",
    binding: {
      strategyId: "mst-04-nifty-iron-condor",
      strategyVersion: "1.0.2",
      configId: "adjcfg-1234567890abcdef",
      configVersion: 2,
      configHash: HASH,
      effectiveStatus: "ACTIVE",
      syncStatus: "SYNCED",
      lastError: null,
      lastSyncedAtUtc: "2026-12-17T16:10:00.000Z",
      updatedAtUtc: "2026-12-17T16:10:00.000Z",
    },
    configs: [
      {
        configId: "adjcfg-1234567890abcdef",
        strategyId: "mst-04-nifty-iron-condor",
        strategyVersion: "1.0.2",
        configVersion: 2,
        configHash: HASH,
        effectiveStatus: "ACTIVE",
        updatedAtUtc: "2026-12-17T16:10:00.000Z",
      },
    ],
    alerts: [
      {
        alertId: "alert-1234567890abcdef",
        stageId: "stage-1",
        triggerType: "DELTA",
        triggerDirection: "ABOVE",
        currentDelta: 0.55,
        currentPrice: 25120.5,
        configuredThreshold: 0.5,
        processingStatus: "ACCEPTED",
        failureCode: null,
        reason: null,
        receivedAtUtc: "2026-12-17T16:11:00.000Z",
      },
    ],
    executions: [
      {
        executionId: "exec-1234567890abcdef",
        stageId: "stage-1",
        templateType: "SYNTHETIC_STRANGLE_SELL",
        status: "COMPLETED",
        executedJson: JSON.stringify({
          status: "COMPLETED",
          requestedQty: 2,
          acceptedQty: 2,
          filledQty: 2,
          avgPrice: 45.5,
          acceptedLegs: 2,
          totalLegs: 2,
        }),
        rejectionReason: null,
        createdAtUtc: "2026-12-17T16:11:05.000Z",
        completedAtUtc: "2026-12-17T16:11:10.000Z",
      },
    ],
  };
}

describe("strategy docs page Kavach adjustment status & audit panel", () => {
  beforeEach(() => {
    mocks.getStrategy.mockReset();
    mocks.getKavachAdjustmentStatus.mockReset();
    mocks.getStrategy.mockResolvedValue(loadSavedStrategyRow());
  });

  it("renders binding, configs, alerts and executions when available", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue(availablePayload());
    render(<StrategyDocsPage />);

    expect(await screen.findByRole("heading", { name: "Kavach adjustment status & audit" })).toBeInTheDocument();
    expect(mocks.getKavachAdjustmentStatus).toHaveBeenCalledWith("mst-04-nifty-iron-condor");
    expect(await screen.findByText("SYNCED")).toBeInTheDocument();
    expect(screen.getAllByText("v2").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("adjcfg-1234567890abcdef").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("DELTA / ABOVE")).toBeInTheDocument();
    expect(screen.getByText(/0\.55/)).toBeInTheDocument();
    expect(screen.getByText(/25120\.5/)).toBeInTheDocument();
    expect(screen.getByText("ACCEPTED")).toBeInTheDocument();
    expect(screen.getAllByText("SYNTHETIC_STRANGLE_SELL").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("COMPLETED")).toBeInTheDocument();
    expect(screen.getByText(/accepted 2\/2/)).toBeInTheDocument();
    expect(screen.getByText(/filled 2/)).toBeInTheDocument();
    expect(screen.getByText(/legs 2\/2/)).toBeInTheDocument();
  });

  it("shows the honest unavailable reason instead of fake data", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue(unavailable());
    render(<StrategyDocsPage />);

    expect(await screen.findByText("Kavach adjustment status unavailable")).toBeInTheDocument();
    expect(screen.getByText("KUBER_ALPHA_UNREACHABLE")).toBeInTheDocument();
    expect(screen.getByText(/ECONNREFUSED/)).toBeInTheDocument();
    expect(screen.getByText(/No fake data is shown/)).toBeInTheDocument();
    expect(screen.queryByText("SYNCED")).not.toBeInTheDocument();
    expect(screen.queryByText("No alerts received.")).not.toBeInTheDocument();
  });

  it.each([
    [401, "Unauthorized"],
    [404, "Strategy not found"],
  ])("handles HTTP %i errors gracefully with error text", async (status, message) => {
    mocks.getKavachAdjustmentStatus.mockRejectedValue(Object.assign(new Error(message), { status }));
    render(<StrategyDocsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load Kavach adjustment status");
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveTextContent(`HTTP ${status}`);
  });

  it("handles missing arrays and missing binding with empty states", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue({
      strategyId: "mst-04-nifty-iron-condor",
      version: "1.0.2",
    });
    render(<StrategyDocsPage />);

    expect(await screen.findByText("No Kavach monitoring binding for this strategy version yet.")).toBeInTheDocument();
    expect(screen.getByText("No persisted adjustment config versions.")).toBeInTheDocument();
    expect(screen.getByText("No alerts received.")).toBeInTheDocument();
    expect(screen.getByText("No adjustment executions yet.")).toBeInTheDocument();
  });

  it("refreshes status when Refresh is clicked", async () => {
    mocks.getKavachAdjustmentStatus
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(availablePayload());
    render(<StrategyDocsPage />);

    expect(await screen.findByText("Kavach adjustment status unavailable")).toBeInTheDocument();
    const refresh = screen.getByRole("button", { name: "Refresh Kavach adjustment status" });
    fireEvent.click(refresh);

    await waitFor(() => expect(mocks.getKavachAdjustmentStatus).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("SYNCED")).toBeInTheDocument();
    expect(screen.getAllByText("v2").length).toBeGreaterThanOrEqual(1);
  });
});
