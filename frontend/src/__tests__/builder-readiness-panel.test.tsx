import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import fs from "fs";
import path from "path";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getKavachAdjustmentStatus: vi.fn(),
}));

vi.mock("@/api/strategies", () => ({
  getKavachAdjustmentStatus: mocks.getKavachAdjustmentStatus,
}));

import { BuilderContextPanel } from "@/components/builder/builder-context-panel";
import { BuilderReadinessInline } from "@/components/builder/builder-readiness-section";
import { computeBuilderReadinessScore } from "@/lib/strategy-builder-readiness";
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import { createDefaultAdjustmentPlan, createDefaultKavachStage } from "@/lib/kavach-adjustment";
import type { Strategy } from "@/types";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function makeCompleteStrategy(): Strategy {
  const strategy = createDefaultStrategy();
  strategy.id = "phase2-builder-strategy";
  strategy.info.name = "Phase 2 Builder Strategy";
  strategy.info.family = "CUSTOM";
  strategy.info.version = "1.2.0";
  strategy.market.indices = ["NIFTY"];
  strategy.market.expiry = ["WEEKLY"];
  strategy.market.tradingHours = { start: "09:15", end: "15:30" };
  strategy.legs = [
    {
      id: "leg-1",
      legNumber: 1,
      action: "SELL",
      side: "CE",
      strikeMethod: "ATM",
      strikeDistance: 0,
      expiry: "WEEKLY",
      quantity: 1,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
    },
  ];
  strategy.entryRules.groups = [
    {
      id: "g1",
      operator: "AND",
      enabled: true,
      priority: 1,
      rules: [
        { id: "r1", category: "PRICE", field: "price", operator: ">", value: 25000, label: "Above 25000" },
      ],
    },
  ];
  strategy.exit.enabled = true;
  strategy.stopLoss.enabled = true;
  strategy.stopLoss.type = "COMBINED_PREMIUM";
  strategy.stopLoss.value = 1500;
  strategy.portfolio.maxCapital = 50000;
  strategy.portfolio.maxMargin = 100000;
  strategy.position.maxPosition = 2;

  const riskPolicy = createDefaultRiskPolicy();
  riskPolicy.stopLoss = {
    ...riskPolicy.stopLoss,
    enabled: true,
    maxLossAmount: 20000,
    maxLossPercent: 15,
    pnlThreshold: -20000,
  };
  riskPolicy.adjustment = {
    ...riskPolicy.adjustment,
    enabled: true,
    permittedAdjustmentTypes: ["STRADDLE_BUY"],
    adjustmentLossThreshold: 10000,
    permittedLossRange: { minLoss: 0, maxLoss: 10000 },
    maxAdjustmentCount: 3,
    deltaAdjustmentThreshold: 0.5,
    maxDeltaExposure: 1.5,
    maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
  };
  strategy.riskPolicy = riskPolicy;

  const stage = createDefaultKavachStage(1, "STRADDLE_BUY");
  stage.trigger.delta = {
    ...stage.trigger.delta,
    enabled: true,
    upperLimit: 0.5,
    lowerLimit: -0.5,
    direction: "ABOVE",
    inclusive: true,
  };
  strategy.adjustmentPlan = createDefaultAdjustmentPlan({
    underlying: "NIFTY",
    expiryType: "WEEKLY",
    tradingSession: { start: "09:15", end: "15:30" },
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled: true,
    stages: [stage],
    configVersion: 2,
  });
  strategy.adjustmentPlan.configHash = "sha256:planhash";
  return strategy;
}

function readyPayload() {
  return {
    strategyId: "phase2-builder-strategy",
    version: "1.2.0",
    binding: {
      strategyId: "phase2-builder-strategy",
      strategyVersion: "1.2.0",
      configId: "cfg-1",
      configVersion: 2,
      configHash: "sha256:planhash",
      effectiveStatus: "ACTIVE",
      syncStatus: "SYNCED",
      lastError: null,
    },
    configs: [
      {
        configId: "cfg-1",
        strategyId: "phase2-builder-strategy",
        strategyVersion: "1.2.0",
        configVersion: 2,
        configHash: "sha256:planhash",
        effectiveStatus: "ACTIVE",
      },
    ],
    alerts: [],
    executions: [
      {
        executionId: "exec-1",
        stageId: "stage-1",
        templateType: "STRADDLE_BUY",
        status: "COMPLETED",
        rejectionReason: null,
      },
    ],
  };
}

function setStore(strategy: Strategy, savedStrategyId: string | null) {
  useStrategyStore.setState({
    strategy,
    savedStrategyId,
    currentStep: 1,
    validationErrors: [],
  });
}

describe("Builder context panel — Phase 2 readiness UI", () => {
  beforeEach(() => {
    mocks.getKavachAdjustmentStatus.mockReset();
    setStore(createDefaultStrategy(), null);
  });

  it("shows score, breakdown, blockers and honest unsaved-draft runtime state; blockers navigate steps", () => {
    renderWithClient(<BuilderContextPanel />);

    expect(screen.getByTestId("builder-readiness-section")).toBeInTheDocument();
    expect(screen.getByText("Builder readiness")).toBeInTheDocument();
    expect(screen.getByTestId("builder-readiness-score").getAttribute("aria-label")).toMatch(
      /Builder readiness \d+(\.\d+)? out of 100/,
    );
    expect(screen.getByText("Core configuration")).toBeInTheDocument();
    expect(screen.getByText("Kavach parameters")).toBeInTheDocument();
    expect(screen.getByText("Adjustment plan")).toBeInTheDocument();
    expect(screen.getByText("Adjustment trades")).toBeInTheDocument();
    expect(screen.getByText(/Unsaved draft: adjustment-trade evidence/)).toBeInTheDocument();
    expect(screen.getByText("Adjustment trade evidence unavailable")).toBeInTheDocument();
    expect(mocks.getKavachAdjustmentStatus).not.toHaveBeenCalled();

    const legBlocker = screen.getByRole("button", { name: /Add at least one enabled leg \(Step 2\)/ });
    fireEvent.click(legBlocker);
    expect(useStrategyStore.getState().currentStep).toBe(2);
  });

  it("fetches read-only Kavach evidence for a saved strategy and shows verified trade readiness", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue(readyPayload());
    setStore(makeCompleteStrategy(), "phase2-builder-strategy");
    renderWithClient(<BuilderContextPanel />);

    await waitFor(() =>
      expect(screen.getByTestId("builder-readiness-score")).toHaveAttribute(
        "aria-label",
        "Builder readiness 100 out of 100, Ready for handoff",
      ),
    );
    expect(mocks.getKavachAdjustmentStatus).toHaveBeenCalledWith("phase2-builder-strategy");
    expect(screen.getByText("Adjustment trades verified")).toBeInTheDocument();
    expect(screen.getByText(/1 completed adjustment trade observed/)).toBeInTheDocument();
    expect(screen.queryByTestId("builder-readiness-cap")).not.toBeInTheDocument();
    expect(screen.getByTestId("builder-readiness-clear")).toBeInTheDocument();
  });

  it("shows unavailable Kuber evidence honestly with capped config-only score", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue({
      available: false,
      reason: "KUBER_ALPHA_UNREACHABLE",
    });
    setStore(makeCompleteStrategy(), "phase2-builder-strategy");
    renderWithClient(<BuilderContextPanel />);

    await waitFor(() =>
      expect(screen.getByTestId("builder-readiness-runtime-detail")).toHaveTextContent(
        /KUBER_ALPHA_UNREACHABLE/,
      ),
    );
    expect(screen.getByTestId("builder-readiness-score")).toHaveAttribute(
      "aria-label",
      "Builder readiness 80 out of 100, Almost ready",
    );
    expect(screen.getByText("Adjustment trade evidence unavailable")).toBeInTheDocument();
    expect(screen.getByTestId("builder-readiness-cap")).toHaveTextContent(
      "Capped at 80: Kuber Alpha adjustment-trade evidence unverified.",
    );
  });

  it("shows not-exercised state when saved strategy has no adjustment trades yet", async () => {
    mocks.getKavachAdjustmentStatus.mockResolvedValue({
      ...readyPayload(),
      executions: [],
    });
    setStore(makeCompleteStrategy(), "phase2-builder-strategy");
    renderWithClient(<BuilderContextPanel />);

    await waitFor(() => expect(screen.getByText("No adjustment trades yet")).toBeInTheDocument());
    expect(screen.getByTestId("builder-readiness-runtime-detail")).toHaveTextContent(
      /No adjustment trades observed yet/,
    );
    expect(screen.getByTestId("builder-readiness-score")).toHaveAttribute(
      "aria-label",
      "Builder readiness 80 out of 100, Almost ready",
    );
  });

  it("shows Unsaved changes in the context panel badge when the saved strategy was edited locally (audit residual fix)", () => {
    const strategy = makeCompleteStrategy();
    setStore(strategy, "phase2-builder-strategy");
    useStrategyStore.setState({ savedSnapshot: JSON.stringify({ ...strategy, info: { ...strategy.info, name: "Old server name" } }) });
    mocks.getKavachAdjustmentStatus.mockResolvedValue(readyPayload());
    renderWithClient(<BuilderContextPanel />);

    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(screen.getByText(/Unsaved changes — server copy is older/)).toBeInTheDocument();
  });

  it("renders the compact inline readiness summary with Kavach and adjustment components", () => {
    const vectorsPath = path.resolve(
      process.cwd(),
      "..",
      "docs",
      "contract-parity",
      "builder-readiness-vectors.json",
    );
    const fixture = JSON.parse(fs.readFileSync(vectorsPath, "utf8"));
    const result = computeBuilderReadinessScore(fixture.vectors[0].facts);
    render(<BuilderReadinessInline readiness={result} />);
    const inline = screen.getByTestId("builder-readiness-inline");
    expect(inline).toHaveTextContent("Builder readiness 100/100");
    expect(inline).toHaveTextContent("Kavach 25/25");
    expect(inline).toHaveTextContent("Adjustments 20/20");
    expect(inline).toHaveTextContent("Trade evidence 15/15");
  });
});
