import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getRouteAStatus: vi.fn(),
  upsertRouteAMapping: vi.fn(),
  enqueueRouteACanonicalPush: vi.fn(),
  processRouteACanonicalPush: vi.fn(),
  retryRouteACanonicalPush: vi.fn(),
  refreshRouteACanonicalStatus: vi.fn(),
  reconcileRouteACanonicalStatuses: vi.fn(),
  addToast: vi.fn(),
  auth: { role: "admin" },
}));

vi.mock("@/api/route-a", () => ({
  getRouteAStatus: mocks.getRouteAStatus,
  upsertRouteAMapping: mocks.upsertRouteAMapping,
  enqueueRouteACanonicalPush: mocks.enqueueRouteACanonicalPush,
  processRouteACanonicalPush: mocks.processRouteACanonicalPush,
  retryRouteACanonicalPush: mocks.retryRouteACanonicalPush,
  refreshRouteACanonicalStatus: mocks.refreshRouteACanonicalStatus,
  reconcileRouteACanonicalStatuses: mocks.reconcileRouteACanonicalStatuses,
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Admin", email: "admin@test.local", role: mocks.auth.role, desk: "Desk" },
    hasAccess: (required: string) => {
      const hierarchy = ["viewer", "analyst", "trader", "risk_approver", "admin"];
      return hierarchy.indexOf(mocks.auth.role) >= hierarchy.indexOf(required);
    },
  }),
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: mocks.addToast, removeToast: vi.fn(), toasts: [] }) };
});

import { RouteAOperatorPanel } from "@/components/route-a/route-a-operator-panel";

function status(flags: { canonicalPush: boolean }) {
  return {
    generatedAt: "2027-01-02T04:00:00.000Z",
    healthStatus: flags.canonicalPush ? "READY" : "DISABLED",
    config: {
      environment: flags.canonicalPush ? "PAPER" : "DISABLED",
      paperOnly: true,
      contractStatus: "PAPER_APPROVED",
      flags: {
        canonicalPush: flags.canonicalPush,
        signalFeed: false,
        sourceIntake: false,
        returnCallback: false,
        reconciliation: false,
      },
      baseUrl: "http://127.0.0.1:5002",
      serviceId: "strategy-factory",
      hasServiceSecret: true,
      hasReturnCallbackSecret: false,
      signalPath: "/api/v2/route-a/signals",
      statusPath: "/api/v2/route-a/signals/{signalId}/status",
      callbackPath: "/api/integration/kuber-alpha/route-a/return-events",
      timeoutMs: 10000,
      callbackToleranceSeconds: 300,
      paperStrategyAllowlistCount: 1,
      sourceIdsCount: 1,
      defaultOwnerSubLoginConfigured: false,
      pushIntervalMs: 15000,
      signalIntervalMs: 10000,
      reconcileIntervalMs: 60000,
      sourcePollIntervalMs: 60000,
    },
    configurationErrors: [],
    summary: { total: 0, pending: 0, processing: 0, sent: 0, ackPending: 0, ackRejected: 0, failed: 0, deadLetter: 0 },
    mappings: [],
    outbox: [],
    routeA: {
      blockers: [],
      flagsEnabledCount: flags.canonicalPush ? 1 : 0,
      signals: { summary: { total: 0, pending: 0, processing: 0, accepted: 0, pendingMain: 0, rejected: 0, failed: 0, deadLetter: 0, unknown: 0 }, recent: [] },
      returns: { summary: { total: 0, applied: 0, duplicate: 0, stale: 0, gap: 0, deadLetter: 0 }, recent: [] },
      sourceEvents: { summary: { total: 0, emitted: 0, held: 0, received: 0 }, recent: [] },
      reconciliation: { enabled: false, candidates: 0 },
    },
  };
}

function renderPanel(flags = { canonicalPush: true }) {
  mocks.getRouteAStatus.mockResolvedValue(status(flags));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <RouteAOperatorPanel
        strategies={[
          { id: "strategy-1", name: "Master Iron Condor", status: "READY", version: "1.0.0" },
          { id: "strategy-2", name: "Momentum Breakout", status: "READY", version: "1.0.1" },
        ]}
      />
    </QueryClientProvider>,
  );
}

describe("RouteAOperatorPanel", () => {
  beforeEach(() => {
    cleanup();
    mocks.auth.role = "admin";
    for (const fn of Object.values(mocks)) {
      if (typeof fn === "function" && "mockReset" in fn) (fn as ReturnType<typeof vi.fn>).mockReset();
    }
    mocks.getRouteAStatus.mockResolvedValue(status({ canonicalPush: true }));
  });

  it("blocks mapping/deployment actions for non-trader roles and shows no trading controls", async () => {
    mocks.auth.role = "analyst";
    renderPanel({ canonicalPush: true });
    expect(await screen.findByTestId("route-a-operator-readonly-note")).toBeInTheDocument();
    expect((screen.getByTestId("route-a-operator-save-mapping") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("route-a-operator-enqueue") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Place order|Square off|Activate strategy/i)).not.toBeInTheDocument();
  });

  it("saves the explicit mapping while canonical push flag is OFF and disables push actions", async () => {
    mocks.upsertRouteAMapping.mockResolvedValue({
      id: "map-1",
      strategyId: "strategy-1",
      externalStrategyId: "SF-STRAT-strategy-1",
      ownerSubLogin: "K01-01",
      sourceId: "SRC-1",
      strategy: { name: "Master Iron Condor" },
    });
    renderPanel({ canonicalPush: false });
    await waitFor(() => expect(mocks.getRouteAStatus).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("route-a-operator-strategy"), { target: { value: "strategy-1" } });
    expect((screen.getByTestId("route-a-operator-external") as HTMLInputElement).value).toBe("SF-STRAT-strategy-1");
    fireEvent.change(screen.getByTestId("route-a-operator-owner"), { target: { value: "K01-01" } });
    fireEvent.change(screen.getByTestId("route-a-operator-source"), { target: { value: "SRC-1" } });
    fireEvent.click(screen.getByTestId("route-a-operator-save-mapping"));
    await waitFor(() =>
      expect(mocks.upsertRouteAMapping).toHaveBeenCalledWith("strategy-1", {
        ownerSubLogin: "K01-01",
        sourceId: "SRC-1",
        externalStrategyId: "SF-STRAT-strategy-1",
      }),
    );
    expect((screen.getByTestId("route-a-operator-enqueue") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("route-a-operator-process") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("route-a-operator-reconcile") as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(mocks.addToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Route A mapping saved" })));
  });

  it("triggers canonical enqueue/process/refresh/reconcile only when canonical push flag is ON", async () => {
    mocks.enqueueRouteACanonicalPush.mockResolvedValue({ id: "push-1", status: "PENDING" });
    mocks.processRouteACanonicalPush.mockResolvedValue({
      processed: 1, sent: 1, pendingAck: 0, rejected: 0, failed: 0, deadLetter: 0, skipped: 0,
    });
    mocks.refreshRouteACanonicalStatus.mockResolvedValue({
      mapping: { id: "map-1", strategyId: "strategy-1", externalStrategyId: "SF-STRAT-strategy-1", ownerSubLogin: "K01-01", kuberStrategyStatus: "REGISTERED_INACTIVE" },
      remoteStatus: { found: true },
    });
    mocks.reconcileRouteACanonicalStatuses.mockResolvedValue({ checked: 1, succeeded: 1, failed: 0, results: [] });
    renderPanel({ canonicalPush: true });
    await waitFor(() => expect(mocks.getRouteAStatus).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("route-a-operator-strategy"), { target: { value: "strategy-1" } });
    expect((screen.getByTestId("route-a-operator-enqueue") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("route-a-operator-enqueue"));
    await waitFor(() => expect(mocks.enqueueRouteACanonicalPush).toHaveBeenCalledWith("strategy-1", { exportedBy: "Admin" }));
    fireEvent.click(screen.getByTestId("route-a-operator-process"));
    await waitFor(() => expect(mocks.processRouteACanonicalPush).toHaveBeenCalledWith(20));
    fireEvent.click(screen.getByTestId("route-a-operator-refresh"));
    await waitFor(() => expect(mocks.refreshRouteACanonicalStatus).toHaveBeenCalledWith("strategy-1"));
    fireEvent.click(screen.getByTestId("route-a-operator-reconcile"));
    await waitFor(() => expect(mocks.reconcileRouteACanonicalStatuses).toHaveBeenCalledWith(50));
  });
});
