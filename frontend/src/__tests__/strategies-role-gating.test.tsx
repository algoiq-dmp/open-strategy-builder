import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => {
  const hierarchy = ["viewer", "analyst", "trader", "risk_approver", "admin"];
  return {
    role: "viewer" as string,
    hierarchy,
    list: vi.fn(),
    remove: vi.fn(),
    push: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: any) => <div>{children}</div>,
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

vi.mock("@/services/backend-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/backend-service")>();
  return {
    ...actual,
    StrategyService: {
      ...actual.StrategyService,
      list: (...args: any[]) => mocks.list(...args),
      remove: (...args: any[]) => mocks.remove(...args),
    },
  };
});

vi.mock("@/components/strategies/strategy-edit-dialog", () => ({
  StrategyEditDialog: () => null,
}));

import StrategiesPage from "@/app/strategies/page";
import { renderWithProviders } from "./helpers/render";

const strategyItem = {
  id: "s-1",
  name: "Role Gating Strategy",
  description: "desc",
  family: "CUSTOM",
  market: "NIFTY",
  status: "DRAFT",
  risk: "MEDIUM",
  version: "1.0.0",
  owner: "Test User",
  updatedAt: new Date().toISOString(),
  governanceStatus: "RISK_CONFIGURATION_PENDING",
  creationMode: "MANUAL",
  legsCount: 1,
  rulesCount: 2,
  adjustmentsCount: 0,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Strategy Bank role gating (audit 1.16)", () => {
  it("hides create/edit/quick-edit/delete controls from viewers while keeping read actions", async () => {
    mocks.role = "viewer";
    mocks.list.mockResolvedValue([strategyItem]);
    renderWithProviders(<StrategiesPage />);

    await waitFor(() => expect(screen.getByText("Role Gating Strategy")).toBeInTheDocument());
    expect(screen.queryByRole("link", { name: /New Strategy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quick edit metadata/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete Role Gating Strategy/i })).not.toBeInTheDocument();
    // Read/observe actions remain available.
    expect(screen.getByRole("button", { name: /Activity for Role Gating Strategy/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Test and validate Role Gating Strategy/i })).toBeInTheDocument();
  });

  it("shows create/edit/quick-edit/delete controls to traders and admins", async () => {
    for (const role of ["trader", "admin"] as const) {
      mocks.role = role;
      mocks.list.mockResolvedValue([strategyItem]);
      renderWithProviders(<StrategiesPage />);
      await waitFor(() => expect(screen.getByText("Role Gating Strategy")).toBeInTheDocument());
      expect(screen.getByRole("link", { name: /New Strategy/i })).toHaveAttribute("href", "/builder?new=1");
      expect(screen.getByRole("link", { name: /^Edit$/i })).toHaveAttribute("href", "/builder?id=s-1");
      expect(screen.getByRole("button", { name: /Quick edit metadata/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Delete Role Gating Strategy/i })).toBeInTheDocument();
      cleanup();
    }
  });
});
