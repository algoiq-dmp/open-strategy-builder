import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  AdjustmentTradeEvidenceDetail,
  BuilderReadinessBankSummary,
} from "@/components/readiness/builder-readiness-ui";
import type { BuilderRuntimeEvidenceResult } from "@/lib/strategy-builder-readiness";

function summary() {
  return {
    average: 80,
    min: 64,
    max: 80,
    byBand: {
      ready: 0,
      almost_ready: 3,
      in_progress: 1,
      needs_work: 0,
      not_started: 0,
    },
    kavachAverage: 21.3,
    adjustmentAverage: 14.5,
    runtimeEvidenceUnavailable: 4,
    runtimeEvidenceNote: "READ_ONLY_KUBER_EVIDENCE_FETCHED_ON_DEMAND_NOT_SERVER_METRICS",
  };
}

function evidence(partial: Partial<BuilderRuntimeEvidenceResult> = {}): BuilderRuntimeEvidenceResult {
  return {
    facts: {
      evidenceStatus: "READY",
      bindingValid: true,
      successfulExecutionCount: 2,
      failedExecutionCount: 0,
      pendingExecutionCount: 0,
      openFailedAlertCount: 0,
      stoppedByStopLoss: false,
    },
    sourceAvailable: true,
    reason: null,
    executionCount: 2,
    alertCount: 0,
    pendingAlertCount: 0,
    ...partial,
  };
}

describe("Phase 4 Builder readiness UI components", () => {
  it("renders bank Builder/Kavach/adjustment summary with runtime evidence note", () => {
    render(<BuilderReadinessBankSummary summary={summary()} />);
    const card = screen.getByTestId("readiness-builder-summary");
    expect(card).toHaveTextContent("Strategy Builder readiness");
    expect(card).toHaveTextContent("80/100");
    expect(card).toHaveTextContent("21.3/25");
    expect(card).toHaveTextContent("14.5/20");
    expect(card).toHaveTextContent("4 strategies");
    expect(screen.getByTestId("readiness-builder-summary-note")).toHaveTextContent(
      "Ready 0 · Almost ready 3 · In progress 1",
    );
    expect(card).toHaveTextContent("loaded on demand");
  });

  it("renders compact dashboard summary without the long note", () => {
    render(
      <BuilderReadinessBankSummary
        summary={summary()}
        compact
        testId="dashboard-builder-readiness-summary"
      />,
    );
    const card = screen.getByTestId("dashboard-builder-readiness-summary");
    expect(card).toHaveTextContent("Strategy Builder readiness");
    expect(card).toHaveTextContent("Kavach parameters avg");
    expect(screen.queryByTestId("readiness-builder-summary-note")).toBeNull();
  });

  it("renders READY adjustment-trade evidence with counts and binding state", () => {
    render(<AdjustmentTradeEvidenceDetail classification={evidence()} strategyName="Alpha" />);
    const detail = screen.getByTestId("readiness-trade-evidence-detail");
    expect(detail).toHaveTextContent("Kuber Alpha adjustment-trade evidence (read-only)");
    expect(detail).toHaveTextContent("Alpha");
    expect(detail).toHaveTextContent("Adjustment trades verified");
    expect(screen.getByTestId("readiness-trade-evidence-summary")).toHaveTextContent(
      "2 completed adjustment trades observed",
    );
    expect(detail).toHaveTextContent("Completed");
    expect(detail).toHaveTextContent("valid");
    expect(detail).toHaveTextContent("does not authorise trading");
  });

  it("renders UNAVAILABLE / NOT_EXERCISED / FAILED evidence honestly", () => {
    const { rerender } = render(
      <AdjustmentTradeEvidenceDetail
        classification={evidence({
          facts: {
            evidenceStatus: "UNAVAILABLE",
            bindingValid: false,
            successfulExecutionCount: 0,
            failedExecutionCount: 0,
            pendingExecutionCount: 0,
            openFailedAlertCount: 0,
            stoppedByStopLoss: false,
          },
          sourceAvailable: false,
          reason: "KUBER_ALPHA_UNREACHABLE",
        })}
      />,
    );
    expect(screen.getByText("Adjustment trade evidence unavailable")).toBeInTheDocument();
    expect(screen.getByTestId("readiness-trade-evidence-summary")).toHaveTextContent(
      /KUBER_ALPHA_UNREACHABLE/,
    );
    expect(screen.getByTestId("readiness-trade-evidence-summary")).toHaveTextContent(
      /No trade evidence was fabricated/,
    );

    rerender(
      <AdjustmentTradeEvidenceDetail
        classification={evidence({
          facts: {
            evidenceStatus: "NOT_EXERCISED",
            bindingValid: true,
            successfulExecutionCount: 0,
            failedExecutionCount: 0,
            pendingExecutionCount: 0,
            openFailedAlertCount: 0,
            stoppedByStopLoss: false,
          },
          executionCount: 0,
        })}
      />,
    );
    expect(screen.getByText("No adjustment trades yet")).toBeInTheDocument();
    expect(screen.getByTestId("readiness-trade-evidence-summary")).toHaveTextContent(
      /No adjustment trades observed yet/,
    );

    rerender(
      <AdjustmentTradeEvidenceDetail
        classification={evidence({
          facts: {
            evidenceStatus: "FAILED",
            bindingValid: true,
            successfulExecutionCount: 0,
            failedExecutionCount: 1,
            pendingExecutionCount: 0,
            openFailedAlertCount: 1,
            stoppedByStopLoss: false,
          },
        })}
      />,
    );
    expect(screen.getByText("Adjustment trade evidence failed")).toBeInTheDocument();
    expect(screen.getByTestId("readiness-trade-evidence-summary")).toHaveTextContent(
      "Failed evidence: 1 failed execution(s), 1 failed alert(s).",
    );
  });

  it("renders loading/error states and invokes refresh callback", () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <AdjustmentTradeEvidenceDetail
        classification={evidence({
          facts: {
            evidenceStatus: "UNAVAILABLE",
            bindingValid: false,
            successfulExecutionCount: 0,
            failedExecutionCount: 0,
            pendingExecutionCount: 0,
            openFailedAlertCount: 0,
            stoppedByStopLoss: false,
          },
          sourceAvailable: false,
          reason: "KUBER_ALPHA_KAVACH_STATUS_NOT_FETCHED",
        })}
        loading
        onRefresh={onRefresh}
      />,
    );
    expect(screen.getByText(/Loading read-only Kavach adjustment status/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Refresh read-only adjustment-trade evidence" }),
    ).toBeDisabled();

    rerender(
      <AdjustmentTradeEvidenceDetail
        classification={evidence()}
        onRefresh={onRefresh}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Refresh read-only adjustment-trade evidence" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <AdjustmentTradeEvidenceDetail
        classification={evidence()}
        error="HTTP 500 upstream unavailable"
        onRefresh={onRefresh}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load Kuber Alpha adjustment-trade evidence: HTTP 500 upstream unavailable",
    );
  });
});
