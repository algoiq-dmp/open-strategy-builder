import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getRouteADashboard: vi.fn(),
  getRouteARemoteHealth: vi.fn(),
}));

vi.mock("@/api/route-a", () => ({
  getRouteADashboard: mocks.getRouteADashboard,
  getRouteARemoteHealth: mocks.getRouteARemoteHealth,
}));

import { RouteAOperationalDashboard } from "@/components/route-a/route-a-operational-dashboard";

function dashboard(overrides: any = {}) {
  return {
    generatedAt: "2027-01-02T04:00:00.000Z",
    readOnly: true,
    definitions: {},
    health: {
      status: "DISABLED",
      blockers: ["ROUTE_A_FLAGS_DISABLED: all Route A feature flags are OFF"],
      configurationErrors: [],
      flagsEnabledCount: 0,
      canonicalPushEnabled: false,
    },
    strategies: { total: 27, draft: 1, validated: 25, pendingValidation: 1 },
    deployment: {
      mapped: 4, canonicalAssigned: 2, pending: 1, deployed: 2, rejected: 1, blocked: 20,
      ackPending: 0, lastSuccessfulAt: "2027-01-01T10:00:00.000Z", lastSuccessfulKind: "CANONICAL_PUSH",
    },
    callbacks: { pending: 1, totalReturnEvents: 3, applied: 1, duplicate: 0, stale: 0, gap: 1, deadLetter: 1 },
    reconciliation: { enabled: false, pending: 3, signalCandidates: 2, returnGaps: 1, hint: "hint" },
    failedDeadLetter: {
      total: 3,
      canonicalPush: { failed: 0, deadLetter: 0 },
      signals: { failed: 0, deadLetter: 1, unknown: 0 },
      returns: { deadLetter: 1, stale: 0, gap: 1 },
      sourceEvents: { held: 1 },
    },
    sourceWiseSignalStatus: [
      {
        sourceId: "SRC-1", sourceType: "AALAP_CALL", provider: "AALAP",
        sourceEvents: { total: 2, emitted: 1, held: 1, received: 0 },
        signals: { total: 2, pending: 0, processing: 0, accepted: 1, pendingMain: 1, rejected: 0, failed: 0, deadLetter: 0, unknown: 0 },
      },
    ],
    kuberConnectivity: {
      state: "DISABLED", configured: false, environment: "DISABLED", baseUrl: "http://127.0.0.1:5002",
      serviceId: "strategy-factory", lastSuccessfulSyncAt: "2027-01-01T10:00:00.000Z",
      lastSuccessfulSyncKind: "CANONICAL_PUSH", lastAttemptAt: "2027-01-01T10:00:00.000Z",
      lastErrorCode: null, lastErrorMessage: null, message: "Route A flags are OFF; Main Kuber Alpha connectivity is not probed or claimed.",
    },
    strategyIssues: [
      { strategyId: "s3", strategyName: "Rejected Strategy", strategyStatus: "READY", strategyVersion: "1.0.0", status: "REJECTED", phase: "CANONICAL_DEPLOYMENT", reasonCode: "EXTERNAL_VERSION_CONFLICT", reasonMessage: "version conflict" },
      { strategyId: "s4", strategyName: "Blocked Strategy", strategyStatus: "READY", strategyVersion: "1.0.0", status: "BLOCKED", phase: "STRATEGY_VALIDATION", reasonCode: "ROUTE_A_APPROVAL_REQUIRED", reasonMessage: "approval missing" },
    ],
    ...overrides,
  };
}

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <RouteAOperationalDashboard />
    </QueryClientProvider>,
  );
}

describe("RouteAOperationalDashboard", () => {
  beforeEach(() => {
    cleanup();
    mocks.getRouteADashboard.mockReset();
    mocks.getRouteARemoteHealth.mockReset();
  });

  it("renders lifecycle metrics, source-wise status, connectivity and blocker reasons without probing when flags are OFF", async () => {
    mocks.getRouteADashboard.mockResolvedValue(dashboard());
    renderDashboard();
    expect(await screen.findByTestId("route-a-operational-dashboard")).toBeInTheDocument();
    await waitFor(() => expect(mocks.getRouteADashboard).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Route A operational lifecycle")).toBeInTheDocument();
    expect(screen.getByText("Rejected Strategy")).toBeInTheDocument();
    expect(screen.getByText(/EXTERNAL_VERSION_CONFLICT: version conflict/)).toBeInTheDocument();
    expect(screen.getAllByText(/ROUTE_A_APPROVAL_REQUIRED: approval missing/).length).toBeGreaterThan(0);
    expect(screen.getByText("SRC-1")).toBeInTheDocument();
    expect(screen.getByText(/Route A canonical push is OFF/)).toBeInTheDocument();
    expect(mocks.getRouteARemoteHealth).not.toHaveBeenCalled();
  });

  it("checks signed S6 health only when canonical push is enabled in PAPER", async () => {
    mocks.getRouteADashboard.mockResolvedValue(dashboard({
      health: { status: "READY", blockers: [], configurationErrors: [], flagsEnabledCount: 1, canonicalPushEnabled: true },
      kuberConnectivity: {
        ...dashboard().kuberConnectivity,
        state: "READY_NOT_VERIFIED", configured: true, environment: "PAPER",
        message: "Route A PAPER configuration is valid but no Kuber Alpha sync/ack has succeeded yet.",
      },
    }));
    mocks.getRouteARemoteHealth.mockResolvedValue({ ok: true, httpStatus: 200, body: { pushEnabled: true } });
    renderDashboard();
    await waitFor(() => expect(mocks.getRouteARemoteHealth).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Signed S6 health: OK \(HTTP 200\)/)).toBeInTheDocument());
  });
});
