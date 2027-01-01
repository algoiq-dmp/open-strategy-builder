import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => {
  const hierarchy = ["viewer", "analyst", "trader", "risk_approver", "admin"];
  return {
    role: "admin" as string,
    hierarchy,
    overview: vi.fn(),
    identities: vi.fn(),
    keys: vi.fn(),
    catalog: vi.fn(),
    audit: vi.fn(),
    addToast: vi.fn(),
  };
});

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Test User", email: "u@test.local", role: mocks.role, desk: "Test" },
    hasAccess: (required: string) =>
      mocks.hierarchy.indexOf(mocks.role) >= 0 &&
      mocks.hierarchy.indexOf(mocks.role) >= mocks.hierarchy.indexOf(required),
    hasRole: (...roles: string[]) => roles.includes(mocks.role),
  }),
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: mocks.addToast, removeToast: vi.fn(), toasts: [] }) };
});

vi.mock("@/api/connectivity", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/connectivity")>();
  return {
    ...actual,
    ConnectivityServiceApi: {
      ...actual.ConnectivityServiceApi,
      overview: (...args: any[]) => mocks.overview(...args),
      identities: (...args: any[]) => mocks.identities(...args),
      keys: (...args: any[]) => mocks.keys(...args),
      catalog: (...args: any[]) => mocks.catalog(...args),
      audit: (...args: any[]) => mocks.audit(...args),
    },
  };
});

vi.mock("@/components/connectivity/dxcc-engine-connectivity-panel", () => ({
  DxccEngineConnectivityPanel: () => <div data-testid="dxcc-panel" />,
}));

import { ConnectivityConsole } from "@/components/connectivity/connectivity-console";

const overviewPayload = {
  generatedAtUtc: new Date().toISOString(),
  overallStatus: "HEALTHY",
  totals: {
    registeredEngines: 12,
    registeredScreeners: 1,
    registeredStrategies: 2,
    configuredConnections: 2,
    activeConnections: 1,
    disconnectedConnections: 1,
    degradedConnections: 0,
    failedConnections: 0,
    expiredApiKeys: 0,
    authenticationFailures: 0,
    averageLatencyMs: 10,
    totalDowntimeSeconds: 0,
    pendingAlerts: 0,
    totalScreenerEvents: 0,
  },
  connections: [],
  alerts: [],
  screeners: [],
  series: { heartbeatHistory: [], authFailures: [], recovery: [] },
};

function resetApi() {
  mocks.overview.mockReset().mockResolvedValue(overviewPayload);
  mocks.identities.mockReset().mockResolvedValue({ identities: [] });
  mocks.keys.mockReset().mockResolvedValue({ keys: [] });
  mocks.catalog.mockReset().mockResolvedValue({ components: [] });
  mocks.audit.mockReset().mockResolvedValue({ entries: [] });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ConnectivityConsole role gating and debounced filters (audit 1.16)", () => {
  it("hides the console from viewers and performs no API calls", async () => {
    resetApi();
    mocks.role = "viewer";
    render(<ConnectivityConsole />);
    expect(screen.getByText(/requires analyst, trader, risk approver or admin access/i)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 320));
    expect(mocks.overview).not.toHaveBeenCalled();
    expect(mocks.identities).not.toHaveBeenCalled();
    expect(mocks.keys).not.toHaveBeenCalled();
    expect(mocks.catalog).not.toHaveBeenCalled();
  });

  it("shows read-only dashboard to analysts and debounces filter typing into one overview query", async () => {
    resetApi();
    mocks.role = "analyst";
    render(<ConnectivityConsole />);

    await waitFor(() => expect(mocks.identities).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mocks.overview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Overall:/i)).toBeInTheDocument());
    expect(screen.queryByText("Generate API key")).not.toBeInTheDocument();

    mocks.overview.mockClear();
    const screenerInput = screen.getByPlaceholderText("Screener ID");
    fireEvent.change(screenerInput, { target: { value: "S" } });
    fireEvent.change(screenerInput, { target: { value: "SC" } });
    fireEvent.change(screenerInput, { target: { value: "SCN007" } });

    // Still inside the 250ms debounce window: no overview request yet.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mocks.overview).not.toHaveBeenCalled();

    await waitFor(() => expect(mocks.overview).toHaveBeenCalledTimes(1), { timeout: 1200 });
    expect(mocks.overview.mock.calls[0][0]).toEqual(
      expect.objectContaining({ screener: "SCN007", engine: "", status: "", user: "", client: "" }),
    );

    // Analyst cannot see operator-only key creation even after opening the API Keys tab.
    fireEvent.click(screen.getByRole("tab", { name: "API Keys" }));
    await waitFor(() => expect(screen.getByText(/API keys \(0\)/i)).toBeInTheDocument());
    expect(screen.queryByText("Generate API key")).not.toBeInTheDocument();
  });

  it("shows operator-only key creation controls to admins", async () => {
    resetApi();
    mocks.role = "admin";
    render(<ConnectivityConsole />);
    await waitFor(() => expect(mocks.overview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("tab", { name: "API Keys" }));
    await waitFor(() => expect(screen.getByText("Generate API key")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Create API Key" })).toBeInTheDocument();
  });
});
