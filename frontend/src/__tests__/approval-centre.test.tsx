import { describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

const mocks = vi.hoisted(() => ({
  approvalAction: vi.fn(),
  addToast: vi.fn(),
  invalidateQueries: vi.fn(async () => undefined),
}));

const authState = vi.hoisted(() => ({
  role: "admin",
  email: "admin@test.local",
  name: "Admin User",
  id: "u-admin",
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: authState.id, name: authState.name, email: authState.email, role: authState.role, desk: "Desk" },
    hasAccess: (required: string) => {
      const hierarchy = ["viewer", "analyst", "trader", "risk_approver", "admin"];
      return hierarchy.indexOf(authState.role) >= hierarchy.indexOf(required);
    },
    hasRole: (...roles: string[]) => roles.includes(authState.role),
  }),
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: mocks.addToast, removeToast: vi.fn(), toasts: [] }) };
});

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock("@/api/strategy-testing", () => ({
  StrategyTestingService: { approvalAction: mocks.approvalAction },
}));

import { ApprovalCentre } from "@/components/testing/approval-centre";
import type { StrategyOverviewRow } from "@/api/strategy-testing";

function row(overrides: Partial<StrategyOverviewRow> = {}): StrategyOverviewRow {
  return {
    strategyId: "strategy-1",
    name: "Strategy One",
    family: "CUSTOM",
    version: "1.0.0",
    strategyStatus: "READY",
    folder: "STR-1",
    healthScore: 69,
    runHealthScore: 100,
    rawHealthScore: 100,
    criticalSafetyOverride: true,
    runCriticalSafetyOverride: false,
    releaseStatus: "BLOCKED",
    latestRunId: "run-1",
    latestRunAt: "2026-12-31T10:00:00.000Z",
    latestScope: "ALL",
    latestConfigHashMatches: true,
    counts: { total: 76, passed: 76, failed: 0, pending: 0, criticalFailures: 0 },
    modules: [],
    loopPreventionPassed: true,
    dailyCheck: { id: "daily-1", checkDate: "2026-12-31", status: "FAILED", passedCount: 18, totalCount: 20, activationAllowed: false, criticalFailedCount: 2 },
    openBugs: 0,
    openCriticalBugs: 0,
    emergencyStopped: false,
    latestReports: [],
    blockers: ["Daily morning health check FAILED — strategy remains disabled until a passing check"],
    approval: null,
    ...overrides,
  };
}

describe("ApprovalCentre UI", () => {
  beforeEach(() => {
    cleanup();
    mocks.approvalAction.mockReset();
    mocks.addToast.mockReset();
    mocks.invalidateQueries.mockClear();
    authState.role = "admin";
    authState.email = "admin@test.local";
    authState.id = "u-admin";
    authState.name = "Admin User";
  });

  it("shows pending vs approval-given tabs and counts", () => {
    const pending = row();
    const given = row({
      strategyId: "strategy-2",
      name: "Strategy Two",
      releaseStatus: "PAPER_APPROVED",
      approval: {
        id: "a2",
        strategyId: "strategy-2",
        strategyVersion: "1.0.0",
        configHash: "hash",
        releaseStatus: "PAPER_APPROVED",
        developerSignoffBy: "dev@test.local",
        developerSignoffAt: "2026-12-31T09:00:00.000Z",
        qaApprovedBy: "qa@test.local",
        qaApprovedAt: "2026-12-31T09:05:00.000Z",
        paperTradingVerifiedBy: "release@test.local",
        paperTradingVerifiedAt: "2026-12-31T09:10:00.000Z",
      },
    });
    render(<ApprovalCentre strategies={[pending, given]} />);
    expect(screen.getByTestId("approval-pending-count").textContent).toBe("1");
    expect(screen.getByTestId("approval-given-count").textContent).toBe("1");
    expect(screen.getByTestId("approval-row-strategy-1")).toBeInTheDocument();
    expect(screen.queryByTestId("approval-row-strategy-2")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("approval-tab-given"));
    expect(screen.getByTestId("approval-row-strategy-2")).toBeInTheDocument();
    expect(screen.queryByTestId("approval-row-strategy-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("approval-stage-PAPER_APPROVE-strategy-2").getAttribute("data-done")).toBe("true");
  });

  it("gives developer sign-off on click and shows an approval-given toast", async () => {
    mocks.approvalAction.mockResolvedValue({ releaseStatus: "BLOCKED", approval: {} });
    render(<ApprovalCentre strategies={[row()]} />);
    const button = screen.getByTestId("approval-action-DEVELOPER_SIGN_OFF-strategy-1") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(mocks.approvalAction).toHaveBeenCalledWith("strategy-1", "DEVELOPER_SIGN_OFF", undefined));
    await waitFor(() => expect(mocks.addToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Approval recorded" })));
  });

  it("blocks QA for the same account as the developer sign-off and PAPER until daily check passes", () => {
    const sameDev = row({
      approval: {
        id: "a1", strategyId: "strategy-1", strategyVersion: "1.0.0", configHash: "hash", releaseStatus: "BLOCKED",
        developerSignoffBy: "admin@test.local", developerSignoffAt: "2026-12-31T09:00:00.000Z",
      },
    });
    render(<ApprovalCentre strategies={[sameDev]} />);
    const qaBtn = screen.getByTestId("approval-action-QA_APPROVE-strategy-1") as HTMLButtonElement;
    expect(qaBtn.disabled).toBe(true);
    expect(qaBtn.title).toContain("different account");

    cleanup();
    const devAndQa = row({
      approval: {
        id: "a2", strategyId: "strategy-1", strategyVersion: "1.0.0", configHash: "hash", releaseStatus: "BLOCKED",
        developerSignoffBy: "dev@test.local", developerSignoffAt: "2026-12-31T09:00:00.000Z",
        qaApprovedBy: "qa@test.local", qaApprovedAt: "2026-12-31T09:05:00.000Z",
      },
      dailyCheck: { id: "d", checkDate: "2026-12-31", status: "FAILED", passedCount: 18, totalCount: 20, activationAllowed: false, criticalFailedCount: 2 },
    });
    render(<ApprovalCentre strategies={[devAndQa]} />);
    const paperBtn = screen.getByTestId("approval-action-PAPER_APPROVE-strategy-1") as HTMLButtonElement;
    expect(paperBtn.disabled).toBe(true);
    expect(paperBtn.title).toContain("daily morning check must PASS");
  });

  it("bulk gives approval to all eligible strategies for the selected stage", async () => {
    mocks.approvalAction.mockResolvedValue({ releaseStatus: "BLOCKED", approval: {} });
    const rows = [row(), row({ strategyId: "strategy-2", name: "Strategy Two" })];
    render(<ApprovalCentre strategies={rows} />);
    const bulk = screen.getByTestId("approval-bulk-DEVELOPER_SIGN_OFF") as HTMLButtonElement;
    expect(bulk.disabled).toBe(false);
    fireEvent.click(bulk);
    await waitFor(() => expect(mocks.approvalAction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mocks.addToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: expect.stringContaining("2/2 approval(s) recorded") })));
  });
});
