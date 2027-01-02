import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as fs from "fs";
import * as path from "path";
import {
  connectorMatrixMeta,
  routeABindingLabel,
  routeAContractLabel,
  routeAFlagEntries,
  routeAHealthLabel,
  routeAHealthTone,
  routeARemoteStatusTone,
  routeAReturnStatusTone,
  routeASignalRawStatuses,
  routeASignalStatusTone,
  summarizeRouteAStatus,
} from "@/lib/route-a";
import type { RouteAStatusResponse } from "@/api/route-a";

vi.mock("@/api/route-a", () => ({
  getRouteAStatus: vi.fn(),
}));

import { getRouteAStatus } from "@/api/route-a";
import { RouteAStatusPanel } from "@/components/route-a/route-a-status-panel";

const mockedStatus = vi.mocked(getRouteAStatus);

function sampleStatus(overrides: Partial<RouteAStatusResponse> = {}): RouteAStatusResponse {
  return {
    generatedAt: "2027-01-02T04:00:00.000Z",
    healthStatus: "DISABLED",
    config: {
      environment: "DISABLED",
      paperOnly: true,
      contractStatus: "TBD",
      flags: {
        canonicalPush: false,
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
      paperStrategyAllowlistCount: 0,
      sourceIdsCount: 0,
      defaultOwnerSubLoginConfigured: false,
      pushIntervalMs: 15000,
      signalIntervalMs: 10000,
      reconcileIntervalMs: 60000,
      sourcePollIntervalMs: 60000,
    },
    configurationErrors: [],
    summary: { pending: 0, processing: 0, sent: 1, ackPending: 1, ackRejected: 0, failed: 0, deadLetter: 0 },
    mappings: [
      {
        id: "map-1",
        strategyId: "strategy-1",
        externalStrategyId: "SF-STRAT-strategy-1",
        ownerSubLogin: "K01-01",
        canonicalStrategyId: "STR-000001-K01-01",
        configVersion: 2,
        kuberStrategyStatus: "REGISTERED_INACTIVE",
        strategy: { id: "strategy-1", name: "Master Iron Condor" },
      },
    ],
    outbox: [
      {
        id: "push-1",
        strategyId: "strategy-1",
        externalStrategyId: "SF-STRAT-strategy-1",
        operation: "POST",
        status: "SENT",
      },
    ],
    routeA: {
      blockers: [
        "ROUTE_A_FLAGS_DISABLED: all Route A feature flags are OFF",
        "ROUTE_A_CONTRACT_NOT_SIGNED: ROUTE_A_CONTRACT_STATUS is TBD",
      ],
      flagsEnabledCount: 0,
      signals: {
        summary: {
          total: 1, pending: 0, processing: 0, accepted: 0, pendingMain: 1, rejected: 0,
          failed: 0, deadLetter: 0, unknown: 0,
        },
        recent: [
          {
            id: "sig-row-1",
            signalId: "SF-SIG-11111111",
            strategyId: "strategy-1",
            externalStrategyId: "SF-STRAT-strategy-1",
            canonicalStrategyId: "STR-000001-K01-01",
            ownerSubLogin: "K01-01",
            sourceId: "SRC-1",
            sourceType: "AALAP_CALL",
            signalType: "ENTRY",
            status: "PENDING_MAIN",
            latestReturnStatus: "ACCEPTED",
            lastReturnSequence: 1,
            strategy: { name: "Master Iron Condor" },
          },
        ],
      },
      returns: {
        summary: { total: 2, applied: 1, duplicate: 0, stale: 0, gap: 1, deadLetter: 0 },
        recent: [
          {
            id: "ret-row-1",
            eventId: "evt-1",
            eventType: "SIGNAL_ACCEPTED",
            sequence: 1,
            signalId: "SF-SIG-11111111",
            processingStatus: "APPLIED",
            receivedAt: "2027-01-02T04:00:00.000Z",
          },
          {
            id: "ret-row-2",
            eventId: "evt-2",
            eventType: "ORDER_FILLED",
            sequence: 3,
            signalId: "SF-SIG-11111111",
            processingStatus: "GAP",
            rejectionReason: "ROUTE_A_RETURN_SEQUENCE_GAP:expected=2",
            receivedAt: "2027-01-02T04:01:00.000Z",
          },
        ],
      },
      sourceEvents: {
        summary: { total: 1, emitted: 0, held: 1, received: 0 },
        recent: [
          {
            id: "src-row-1",
            sourceId: "SRC-1",
            provider: "AALAP",
            eventKey: "k1",
            status: "HELD",
            reasonCode: "ROUTE_A_SOURCE_MAPPING_NOT_FOUND",
            receivedAt: "2027-01-02T03:59:00.000Z",
          },
        ],
      },
      reconciliation: {
        enabled: false,
        candidates: 1,
        lastReconcileHint: "POST /api/route-a/signals/reconcile (admin/trader).",
      },
    },
    ...overrides,
  };
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <RouteAStatusPanel />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("Route A pure helpers (Sprint 6)", () => {
  it("maps flags, contract status and health labels", () => {
    const flags = routeAFlagEntries({
      flags: {
        canonicalPush: true,
        signalFeed: false,
        sourceIntake: false,
        returnCallback: true,
        reconciliation: false,
      },
    });
    expect(flags.map((f) => `${f.key}:${f.enabled ? "ON" : "OFF"}`)).toEqual([
      "canonicalPush:ON",
      "signalFeed:OFF",
      "sourceIntake:OFF",
      "returnCallback:ON",
      "reconciliation:OFF",
    ]);
    expect(flags.every((f) => f.description.length > 10)).toBe(true);
    expect(routeAContractLabel("TBD")).toBe("TBD");
    expect(routeAContractLabel("PAPER_APPROVED")).toBe("Paper approved");
    expect(routeAContractLabel("SIGNED")).toBe("Signed");
    expect(routeAHealthLabel("DISABLED")).toBe("Disabled (flags OFF)");
    expect(routeAHealthLabel("READY")).toBe("Enabled (PAPER)");
    expect(routeAHealthLabel("CONFIG_INVALID")).toBe("Configuration invalid");
    expect(routeAHealthTone("READY")).toBe("success");
    expect(routeAHealthTone("CONFIG_INVALID")).toBe("destructive");
    expect(routeASignalStatusTone("REJECTED")).toBe("destructive");
    expect(routeASignalStatusTone("PENDING_MAIN")).toBe("warning");
    expect(routeAReturnStatusTone("GAP")).toBe("warning");
    expect(routeAReturnStatusTone("APPLIED")).toBe("success");
  });

  it("surfaces raw Kuber progress/terminal statuses distinct from local ACCEPTED", () => {
    expect(
      routeASignalRawStatuses({
        status: "ACCEPTED",
        mainStatus: "FILLED",
        latestStatus: "PARTIALLY_FILLED",
      }),
    ).toEqual(["PARTIALLY_FILLED", "FILLED"]);
    expect(
      routeASignalRawStatuses({ status: "ACCEPTED", mainStatus: "CANCELLED", latestStatus: null }),
    ).toEqual(["CANCELLED"]);
    expect(
      routeASignalRawStatuses({
        status: "REJECTED",
        mainStatus: "UNKNOWN_RECONCILIATION_REQUIRED",
        latestStatus: "UNKNOWN_RECONCILIATION_REQUIRED",
      }),
    ).toEqual(["UNKNOWN_RECONCILIATION_REQUIRED"]);
    // Same as local status is not duplicated as a second badge.
    expect(
      routeASignalRawStatuses({ status: "ACCEPTED", mainStatus: "ACCEPTED", latestStatus: "ACCEPTED" }),
    ).toEqual([]);
    expect(routeARemoteStatusTone("FILLED")).toBe("success");
    expect(routeARemoteStatusTone("PARTIALLY_FILLED")).toBe("warning");
    expect(routeARemoteStatusTone("CANCELLED")).toBe("warning");
    expect(routeARemoteStatusTone("UNKNOWN_RECONCILIATION_REQUIRED")).toBe("destructive");
    expect(routeARemoteStatusTone("VALIDATED")).toBe("warning");
  });

  it("summarizes Route A status counts and blockers", () => {
    const view = summarizeRouteAStatus(sampleStatus());
    expect(view).toMatchObject({
      healthStatus: "DISABLED",
      healthLabel: "Disabled (flags OFF)",
      anyFlagEnabled: false,
      enabledFlagCount: 0,
      mappingCount: 1,
      canonicalTotal: 1,
      canonicalSent: 1,
      signalTotal: 1,
      signalAttention: 0,
      returnTotal: 2,
      returnApplied: 1,
      returnAttention: 1,
      returnDeadLetter: 0,
      sourceTotal: 1,
      sourceHeld: 1,
      reconciliationCandidates: 1,
    });
    expect(view.blockers).toHaveLength(2);
    const ready = summarizeRouteAStatus(
      sampleStatus({
        healthStatus: "READY",
        routeA: { ...sampleStatus().routeA, flagsEnabledCount: 2, blockers: [] },
      }),
    );
    expect(ready.anyFlagEnabled).toBe(true);
    expect(ready.enabledFlagCount).toBe(2);
  });

  it("maps Route A source binding labels and connector matrix statuses honestly", () => {
    expect(routeABindingLabel(null).label).toBe("Route A not configured");
    expect(
      routeABindingLabel({
        enabled: false,
        sourceId: "SRC-1",
        sourceType: "AALAP_CALL",
        ownerSubLogin: "",
        strategyAllowlist: [],
        paperTestSource: false,
        pollingEnabled: false,
        executionDefaults: {},
      }).label,
    ).toBe("Route A binding off");
    const testSource = routeABindingLabel({
      enabled: true,
      sourceId: "SRC-1",
      sourceType: "MANUAL",
      ownerSubLogin: "K01-01",
      strategyAllowlist: ["x"],
      paperTestSource: true,
      pollingEnabled: false,
      executionDefaults: {},
    });
    expect(testSource.label).toBe("Route A paper test source");
    expect(testSource.tone).toBe("warning");
    expect(testSource.detail).toMatch(/not a real provider connector/i);
    expect(
      routeABindingLabel({
        enabled: true,
        sourceId: "SRC-1",
        sourceType: "AALAP_CALL",
        ownerSubLogin: "K01-01",
        strategyAllowlist: [],
        paperTestSource: false,
        pollingEnabled: true,
        executionDefaults: {},
      }).label,
    ).toBe("Route A bound");

    expect(connectorMatrixMeta("AALAP").status).toBe("CONFIG_ONLY");
    expect(connectorMatrixMeta("Custom", "AALAP").status).toBe("CONFIG_ONLY");
    expect(connectorMatrixMeta("STOCK_OPTIONS").status).toBe("BLOCKED_OWNER");
    expect(connectorMatrixMeta("Spread Watch").status).toBe("BLOCKED_OWNER");
    expect(connectorMatrixMeta("delta_screener").status).toBe("BLOCKED_OWNER");
    expect(connectorMatrixMeta("some-other-provider").status).toBe("GENERIC_CONFIG_ONLY");
  });
});

describe("Route A read-only status panel (Sprint 6)", () => {
  it("renders flags, mappings, signals, return feedback, source events and refresh only", async () => {
    mockedStatus.mockResolvedValue(sampleStatus());
    renderPanel();
    expect(screen.getByText("Route A alignment (read-only)")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Disabled (flags OFF)")).toBeInTheDocument(), {
      timeout: 3000,
    });
    expect(screen.getAllByText("Canonical push (S6): OFF").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Master Iron Condor").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("SF-STRAT-strategy-1")).toBeInTheDocument();
    expect(screen.getByText("STR-000001-K01-01")).toBeInTheDocument();
    expect(screen.getAllByText("SF-SIG-11111111").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("SIGNAL_ACCEPTED")).toBeInTheDocument();
    expect(screen.getByText("ROUTE_A_RETURN_SEQUENCE_GAP:expected=2")).toBeInTheDocument();
    expect(screen.getByText("ROUTE_A_SOURCE_MAPPING_NOT_FOUND")).toBeInTheDocument();
    expect(screen.getByText(/ROUTE_A_FLAGS_DISABLED/)).toBeInTheDocument();
    expect(screen.getByText(/no strategy activation, deployment, order or position/i)).toBeInTheDocument();

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("Refresh Route A status");
    expect(screen.queryByRole("button", { name: /activate|deploy|order|buy|sell|square/i })).toBeNull();
  });

  it("shows raw Kuber status badges so CANCELLED / PARTIALLY_FILLED are not shown as simply ACCEPTED", async () => {
    const base = sampleStatus();
    mockedStatus.mockResolvedValue(
      sampleStatus({
        routeA: {
          ...base.routeA,
          signals: {
            summary: { ...base.routeA.signals.summary, total: 2, accepted: 2, pendingMain: 0 },
            recent: [
              {
                id: "sig-raw-1",
                signalId: "SF-SIG-CANCELLED1",
                strategyId: "strategy-1",
                externalStrategyId: "SF-STRAT-strategy-1",
                canonicalStrategyId: "STR-000001-K01-01",
                ownerSubLogin: "K01-01",
                sourceId: "SRC-1",
                sourceType: "AALAP_CALL",
                signalType: "ENTRY",
                status: "ACCEPTED",
                mainStatus: "FILLED",
                latestStatus: "PARTIALLY_FILLED",
                reasonCode: null,
                strategy: { name: "Master Iron Condor" },
              },
              {
                id: "sig-raw-2",
                signalId: "SF-SIG-UNKNOWN01",
                strategyId: "strategy-1",
                externalStrategyId: "SF-STRAT-strategy-1",
                canonicalStrategyId: "STR-000001-K01-01",
                ownerSubLogin: "K01-01",
                sourceId: "SRC-1",
                sourceType: "AALAP_CALL",
                signalType: "ENTRY",
                status: "REJECTED",
                mainStatus: "UNKNOWN_RECONCILIATION_REQUIRED",
                latestStatus: "UNKNOWN_RECONCILIATION_REQUIRED",
                reasonCode: "VEGA_TIMEOUT",
                reasonMessage: "ambiguous venue state",
                strategy: { name: "Master Iron Condor" },
              },
            ],
          },
        },
      }),
    );
    renderPanel();
    await waitFor(() => expect(screen.getByText("Kuber: PARTIALLY_FILLED")).toBeInTheDocument(), {
      timeout: 3000,
    });
    expect(screen.getByText("Kuber: FILLED")).toBeInTheDocument();
    expect(screen.getByText("Kuber: UNKNOWN_RECONCILIATION_REQUIRED")).toBeInTheDocument();
    expect(screen.getByText(/VEGA_TIMEOUT — ambiguous venue state/)).toBeInTheDocument();
    // Local mapped badges remain for both rows.
    expect(screen.getAllByText("ACCEPTED").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("REJECTED").length).toBeGreaterThanOrEqual(1);
  });

  it("shows an honest unavailable state with retry when the API fails", async () => {
    mockedStatus.mockRejectedValue(new Error("Route A endpoint unavailable"));
    renderPanel();
    await waitFor(() => expect(screen.getByText("Route A status unavailable")).toBeInTheDocument(), {
      timeout: 5000,
    });
    expect(screen.getByText("Route A endpoint unavailable")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons.some((b) => b.getAttribute("aria-label") === "Refresh Route A status")).toBe(true);
    expect(buttons.some((b) => /retry/i.test(b.textContent ?? ""))).toBe(true);
  });

  it("wires the read-only panel into readiness and source Route A binding into external sources", () => {
    const read = (rel: string) =>
      fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");
    expect(read("app/readiness/page.tsx")).toContain("RouteAStatusPanel");
    expect(read("app/external-sources/page.tsx")).toContain("routeABindingLabel");
    expect(read("app/external-sources/page.tsx")).toContain("connectorMatrixMeta");
    expect(read("app/external-sources/[id]/page.tsx")).toContain("source-route-a-binding");
    expect(read("app/external-sources/[id]/page.tsx")).toContain("getSourceRouteABinding");
  });
});
