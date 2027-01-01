import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AiPreviewPanel } from "@/components/ai-builder/preview-panel";

afterEach(() => cleanup());

function makeSession(overrides: Record<string, any> = {}) {
  return {
    id: "s1",
    title: "NIFTY expiry short ATM CE",
    language: "en",
    status: "CONFIGURATION_READY",
    messages: [],
    draft: {
      underlying: "NIFTY",
      strategyType: "CUSTOM_MULTI_LEG",
      expiry: "WEEKLY",
      entryConditions: [{ field: "price", operator: "<", value: "open", category: "PRICE" }],
      legs: [{ action: "SELL", side: "CE", strikeMethod: "ATM" }],
      quantity: { lots: 1 },
      risk: { overallStopLoss: 25000 },
    },
    fieldSources: {},
    pendingQuestions: [],
    assumptions: ["Entry when delta is above 0.3"],
    warnings: [],
    interpreter: "local",
    preview: {
      generationId: "g1",
      generationNumber: 1,
      status: "CONFIGURATION_READY",
      ready: true,
      missingFields: [],
      questions: [],
      draft: {
        underlying: "NIFTY",
        strategyType: "CUSTOM_MULTI_LEG",
        expiry: "WEEKLY",
        entryConditions: [{ field: "price", operator: "<", value: "open", category: "PRICE" }],
        legs: [{ action: "SELL", side: "CE", strikeMethod: "ATM" }],
        quantity: { lots: 1 },
        risk: { overallStopLoss: 25000 },
      },
      fieldSources: {},
      config: {
        schemaVersion: 1,
        name: "NIFTY expiry short ATM CE",
        description: null,
        strategyType: "CUSTOM_MULTI_LEG",
        family: "CUSTOM_MULTI_LEG",
        underlying: "NIFTY",
        exchange: "NSE",
        segment: "FNO",
        expiry: "WEEKLY",
        marketConditions: [],
        entryConditions: [{ field: "price", operator: "<", value: "open", category: "PRICE" }],
        exitConditions: [],
        ivConditions: {},
        deltaConditions: {},
        strikeSelection: { method: "ATM", value: null },
        legs: [
          {
            legNumber: 1,
            action: "SELL",
            side: "CE",
            strikeMethod: "ATM",
            strikeDistance: 0,
            delta: null,
            premium: null,
            expiry: "WEEKLY",
            lots: 1,
            quantity: 1,
          },
        ],
        quantity: { lots: 1, quantity: 1, lotSize: null },
        risk: { overallStopLoss: 25000 },
        assumptions: ["Entry when delta is above 0.3"],
        warnings: [],
        unresolved: [],
        fieldSources: {},
      },
      validation: {
        ok: true,
        errors: [],
        warnings: [
          {
            code: "EXIT_RULE_MISSING",
            message: "No target, trailing stop or exit condition is configured; the position would need a manual exit.",
            field: "risk",
          },
          {
            code: "QUANTITY_DEFAULTED",
            message: "Quantity was not specified and defaulted to 1 lot; confirm the lot size and quantity before approval.",
            field: "quantity",
          },
          {
            code: "ASSUMPTION_RULE_NOT_IN_CONFIG",
            message: "Assumption mentions delta but no entry condition references it.",
            field: "entryConditions",
          },
        ],
        checks: {
          schema: true, instruments: true, expiry: true, legs: true,
          entryConditions: true, exitRules: false, risk: true, quantity: true, conflicts: true,
        },
        backtest: { executed: false, reason: "No backtest engine is connected." },
      },
      explanation: "NIFTY expiry short ATM CE.",
      pendingApproval: false,
      saved: null,
    },
    approvals: [],
    savedStrategyId: null,
    savedTemplateId: null,
    savedTemplateCode: null,
    attachments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  } as any;
}

function renderPanel(overrides: Record<string, any> = {}, onApproveAndSave = vi.fn()) {
  const session = makeSession(overrides);
  render(
    <AiPreviewPanel
      session={session}
      canWrite
      busyAction={null}
      onApproveAndSave={onApproveAndSave}
      onSave={vi.fn()}
      onReject={vi.fn()}
      onExplain={vi.fn()}
      onModify={vi.fn()}
      onNewSession={vi.fn()}
    />,
  );
  return onApproveAndSave;
}

describe("AI Builder approval warnings acknowledgement (audit residual fix)", () => {
  it("requires explicit acknowledgement before approving warnings (exit/quantity/assumption)", () => {
    const onApprove = renderPanel();
    const button = screen.getByRole("button", { name: /Approve & Create Strategy/ }) as HTMLButtonElement;
    expect(button).toBeDisabled();
    const checkbox = screen.getByLabelText("Acknowledge AI validation warnings");
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onApprove).toHaveBeenCalledWith({ acknowledgeWarnings: true });
  });

  it("does not require acknowledgement when there are no critical warnings", () => {
    const session = makeSession();
    session.preview.validation.warnings = [];
    const onApprove = vi.fn();
    render(
      <AiPreviewPanel
        session={session}
        canWrite
        busyAction={null}
        onApproveAndSave={onApprove}
        onSave={vi.fn()}
        onReject={vi.fn()}
        onExplain={vi.fn()}
        onModify={vi.fn()}
        onNewSession={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText("Acknowledge AI validation warnings")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: /Approve & Create Strategy/ });
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onApprove).toHaveBeenCalledWith({ acknowledgeWarnings: false });
  });

  it("explains derived riskPolicy/adjustmentPlan and pending governance after save", () => {
    const session = makeSession();
    session.preview.saved = { strategyId: "strategy-12345678", templateId: "template-12345678", templateCode: "AI-NIFTY-001" };
    session.status = "SAVED";
    render(
      <AiPreviewPanel
        session={session}
        canWrite
        busyAction={null}
        onApproveAndSave={vi.fn()}
        onSave={vi.fn()}
        onReject={vi.fn()}
        onExplain={vi.fn()}
        onModify={vi.fn()}
        onNewSession={vi.fn()}
      />,
    );
    expect(screen.getByText(/derived risk policy and default disabled adjustment plan/i)).toBeInTheDocument();
    expect(screen.getByText(/Complete Master Risk Governance/i)).toBeInTheDocument();
  });
});
