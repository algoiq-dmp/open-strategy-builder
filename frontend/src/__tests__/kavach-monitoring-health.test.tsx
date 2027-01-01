import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultStrategy } from "@/lib/strategy-defaults";
import { createDefaultAdjustmentPlan } from "@/lib/kavach-adjustment";
import {
  KavachAdjustmentRulesSection,
  resolveKavachHealthStrategyId,
} from "@/components/builder/kavach-adjustment-rules-section";

const mocks = vi.hoisted(() => ({
  getKavachMonitoringHealth: vi.fn(),
}));

vi.mock("@/api/strategies", () => ({
  getKavachMonitoringHealth: mocks.getKavachMonitoringHealth,
}));

const STRATEGY_ID = "mst-04-nifty-iron-condor";
const VERSION = "1.0.2";
const HASH = "sha256:abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

function makeStrategy(id = STRATEGY_ID) {
  const strategy = createDefaultStrategy();
  strategy.id = id;
  strategy.info.name = "Monitoring Health Strategy";
  strategy.info.version = VERSION;
  strategy.adjustmentPlan = createDefaultAdjustmentPlan();
  return strategy;
}

function makeConfig(overrides: Record<string, unknown> = {}) {
  return {
    strategyId: STRATEGY_ID,
    strategyVersion: VERSION,
    adjustmentConfigId: "adjcfg-1234567890abcdef",
    configVersion: 2,
    configHash: HASH,
    effectiveStatus: "ACTIVE",
    underlying: "NIFTY",
    expiry: "2026-12-24",
    monitoring: { intervalMs: 1000, dataSource: "TALKDELTA", portfolioName: null },
    stageCount: 2,
    enabledStageCount: 2,
    activeStageId: "stage-1",
    completedStageIds: ["stage-0"],
    stoppedByStopLoss: false,
    lastValues: { delta: 0.42, price: 25100.5 },
    lastSampleAt: "2026-12-18T09:20:00.000Z",
    lastSampleSource: "TALKDELTA",
    lastSampleIsSimulated: false,
    matchedPortfolioName: "AlphaDesk",
    lastError: null,
    ...overrides,
  };
}

function talkDelta(overrides: Record<string, unknown> = {}) {
  return {
    source: "TALKDELTA",
    mode: "LIVE",
    isSimulated: false,
    configured: true,
    apiUrl: "http://talkdelta.local:9000/api?token=top-secret&user=u#frag",
    portfolios: [
      { portfolioName: "AlphaDesk", scripName: "NIFTY", totalDelta: 0.42, marketRate: 25100.5, updatedAt: "2026-12-18T09:20:00.000Z" },
      { portfolioName: "BetaDesk", scripName: "BANKNIFTY", totalDelta: -0.15, marketRate: 63000.25, updatedAt: "2026-12-18T09:20:00.000Z" },
    ],
    lastFetchAt: "2026-12-18T09:20:00.000Z",
    lastError: null,
    ...overrides,
  };
}

function availablePayload(overrides: Record<string, any> = {}) {
  const { monitoringStatus: statusOverride, ...rest } = overrides;
  return {
    available: true,
    kavachConfigured: true,
    reachable: true,
    reason: null,
    strategyId: STRATEGY_ID,
    version: VERSION,
    binding: {
      strategyId: STRATEGY_ID,
      strategyVersion: VERSION,
      configId: "adjcfg-1234567890abcdef",
      configVersion: 2,
      configHash: HASH,
      effectiveStatus: "ACTIVE",
      syncStatus: "SYNCED",
      lastError: null,
      lastSyncedAtUtc: "2026-12-18T09:19:00.000Z",
      updatedAtUtc: "2026-12-18T09:19:00.000Z",
    },
    monitoringStatus: {
      configs: [makeConfig()],
      talkDelta: talkDelta(),
      alertCounts: { received: 2, accepted: 1, pendingOutbox: 0 },
      generatedAt: "2026-12-18T09:20:01.000Z",
      ...(statusOverride ?? {}),
    },
    ...rest,
  };
}

function unavailablePayload(overrides: Record<string, unknown> = {}) {
  return {
    available: false,
    kavachConfigured: false,
    reachable: false,
    reason: "KAVACH_NOT_CONFIGURED",
    strategyId: STRATEGY_ID,
    version: VERSION,
    binding: null,
    monitoringStatus: null,
    ...overrides,
  };
}

describe("resolveKavachHealthStrategyId", () => {
  it("uses saved ids, accepts non-UUID slug ids and rejects drafts/uuids/temp ids", () => {
    expect(resolveKavachHealthStrategyId("saved-id", undefined, undefined)).toBe("saved-id");
    expect(resolveKavachHealthStrategyId(null, STRATEGY_ID, STRATEGY_ID)).toBe(STRATEGY_ID);
    expect(resolveKavachHealthStrategyId(null, undefined, "n20-03-iron-condor")).toBe("n20-03-iron-condor");
    expect(resolveKavachHealthStrategyId(null, "3f1c9f1e-1111-4222-8333-444455556666", "3f1c9f1e-1111-4222-8333-444455556666")).toBeNull();
    expect(resolveKavachHealthStrategyId(null, "temp-strategy-1", "temp-strategy-1")).toBeNull();
    expect(resolveKavachHealthStrategyId("new-draft", undefined, undefined)).toBeNull();
    expect(resolveKavachHealthStrategyId(null, undefined, undefined)).toBeNull();
  });
});

describe("Kavach TalkDelta mapping & monitoring health card", () => {
  beforeEach(() => {
    mocks.getKavachMonitoringHealth.mockReset();
    useStrategyStore.getState().reset();
    useStrategyStore.setState({
      strategy: makeStrategy(),
      savedStrategyId: STRATEGY_ID,
      currentStep: 7,
    });
  });

  it("shows LIVE TalkDelta health with portfolio list and lets the user pick a mapping", async () => {
    mocks.getKavachMonitoringHealth.mockResolvedValue(availablePayload());
    render(<KavachAdjustmentRulesSection strategyId={STRATEGY_ID} />);

    expect(await screen.findByRole("heading", { name: "TalkDelta Mapping & Monitoring Health" })).toBeInTheDocument();
    expect(mocks.getKavachMonitoringHealth).toHaveBeenCalledWith(STRATEGY_ID);

    expect((await screen.findAllByText("LIVE")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Kavach configured")).toBeInTheDocument();
    expect(screen.getByText("Kuber Alpha reachable")).toBeInTheDocument();
    expect(screen.getByText("config found")).toBeInTheDocument();
    expect(screen.getAllByText("ACTIVE").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("SYNCED")).toBeInTheDocument();
    expect(screen.getByText("stage-1")).toBeInTheDocument();
    expect(screen.getByText("stage-0")).toBeInTheDocument();
    expect(screen.queryByText("STOPPED BY STOP LOSS")).not.toBeInTheDocument();

    // Last values + matched portfolio + sample metadata.
    expect(screen.getByText("0.42")).toBeInTheDocument();
    expect(screen.getByText("25100.5")).toBeInTheDocument();
    expect(screen.getAllByText("AlphaDesk").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("live").length).toBeGreaterThanOrEqual(1);

    // Alert counts and generated timestamp.
    expect(screen.getByLabelText("Kavach alert counts")).toHaveTextContent("received");
    expect(screen.getByLabelText("Kavach alert counts")).toHaveTextContent("2");
    expect(screen.getByText("2026-12-18T09:20:01.000Z")).toBeInTheDocument();

    // Available portfolio list populates the datalist and is shown in the card.
    const optionValues = Array.from(
      document.querySelectorAll("#kavach-talkdelta-portfolio-options option"),
    ).map((option) => option.getAttribute("value"));
    expect(optionValues).toEqual(["AlphaDesk", "BetaDesk"]);
    const portfolioList = screen.getByLabelText("Available TalkDelta portfolios");
    expect(portfolioList).toHaveTextContent("BetaDesk");
    expect(screen.getByLabelText("Configured TalkDelta portfolio mapping")).toHaveTextContent("auto");

    // Selecting a reported portfolio updates the plan.monitoring.portfolioName store field.
    fireEvent.change(screen.getByLabelText("TalkDelta Portfolio Name"), { target: { value: "BetaDesk" } });
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.monitoring.portfolioName).toBe("BetaDesk");
    expect(screen.getByLabelText("Configured TalkDelta portfolio mapping")).toHaveTextContent("BetaDesk");

    // Query tokens/userinfo in apiUrl are never rendered.
    expect(screen.queryByText(/top-secret/)).not.toBeInTheDocument();
    expect(screen.getByText("http://talkdelta.local:9000/api?…")).toBeInTheDocument();

    // Clearing the mapping falls back to auto-match by underlying.
    fireEvent.change(screen.getByLabelText("TalkDelta Portfolio Name"), { target: { value: "" } });
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.monitoring.portfolioName).toBeNull();
    expect(screen.getByLabelText("Configured TalkDelta portfolio mapping")).toHaveTextContent("auto");
  });

  it("labels simulated TalkDelta data clearly as not live", async () => {
    mocks.getKavachMonitoringHealth.mockResolvedValue(
      availablePayload({
        monitoringStatus: {
          talkDelta: talkDelta({ mode: "SIMULATED", isSimulated: true }),
          configs: [makeConfig({ lastSampleIsSimulated: true })],
        },
      }),
    );
    render(<KavachAdjustmentRulesSection />);

    expect(await screen.findByText("TalkDelta feed")).toBeInTheDocument();
    expect(screen.getAllByText("SIMULATED (not live data)").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Last sample came from simulated TalkDelta data/)).toBeInTheDocument();
    expect(screen.getByText("yes (not live data)")).toBeInTheDocument();
    expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
  });

  it("shows available health honestly when no Kavach config exists for this strategy", async () => {
    mocks.getKavachMonitoringHealth.mockResolvedValue(
      availablePayload({
        binding: null,
        monitoringStatus: {
          configs: [makeConfig({ strategyId: "some-other-strategy", strategyVersion: "9.9.9" })],
        },
      }),
    );
    render(<KavachAdjustmentRulesSection />);

    expect(await screen.findByText("config not found")).toBeInTheDocument();
    expect(screen.getByText("No active Kavach monitoring config for this strategy version was reported by Kavach.")).toBeInTheDocument();
    // TalkDelta feed health still renders for the operator.
    expect(screen.getAllByText("LIVE").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("No Kavach monitoring binding for this strategy version yet.")).not.toBeInTheDocument();
  });

  it("shows the honest unavailable reason without fabricating health", async () => {
    mocks.getKavachMonitoringHealth.mockResolvedValue(unavailablePayload());
    render(<KavachAdjustmentRulesSection />);

    expect(await screen.findByText("Kavach monitoring health unavailable")).toBeInTheDocument();
    expect(screen.getByText("KAVACH_NOT_CONFIGURED")).toBeInTheDocument();
    expect(screen.getByText(/No fake health data is shown/)).toBeInTheDocument();
    expect(screen.getByText(/Kavach configured:/)).toBeInTheDocument();
    expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
    expect(screen.queryByText("SIMULATED (not live data)")).not.toBeInTheDocument();
    expect(screen.queryByText("config found")).not.toBeInTheDocument();
  });

  it("renders partial health payloads defensively", async () => {
    mocks.getKavachMonitoringHealth.mockResolvedValue({
      available: true,
      kavachConfigured: true,
      reachable: true,
      strategyId: STRATEGY_ID,
      version: VERSION,
      binding: null,
      monitoringStatus: null,
    });
    render(<KavachAdjustmentRulesSection />);

    expect(await screen.findByText("TalkDelta source status was not reported by Kavach.")).toBeInTheDocument();
    expect(screen.getByText("config not found")).toBeInTheDocument();
    expect(screen.getByText("No alert counts reported.")).toBeInTheDocument();
    expect(screen.getByLabelText("Configured TalkDelta portfolio mapping")).toHaveTextContent("auto");
  });

  it("shows request errors honestly", async () => {
    mocks.getKavachMonitoringHealth.mockRejectedValue(
      Object.assign(new Error("Strategy not found"), { status: 404 }),
    );
    render(<KavachAdjustmentRulesSection />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load Kavach monitoring health: Strategy not found (HTTP 404)");
    expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
  });

  it("refreshes health when Refresh is clicked", async () => {
    mocks.getKavachMonitoringHealth
      .mockResolvedValueOnce(unavailablePayload({ reason: "KAVACH_UNREACHABLE", detail: "connect ECONNREFUSED" }))
      .mockResolvedValueOnce(availablePayload());
    render(<KavachAdjustmentRulesSection />);

    expect(await screen.findByText("Kavach monitoring health unavailable")).toBeInTheDocument();
    expect(screen.getByText("KAVACH_UNREACHABLE")).toBeInTheDocument();
    expect(screen.getByText(/ECONNREFUSED/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh Kavach monitoring health" }));
    await waitFor(() => expect(mocks.getKavachMonitoringHealth).toHaveBeenCalledTimes(2));
    expect((await screen.findAllByText("LIVE")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("config found")).toBeInTheDocument();
  });

  it("does not query live health for a new/unsaved strategy and explains why", async () => {
    useStrategyStore.getState().reset();
    useStrategyStore.setState({ strategy: createDefaultStrategy(), savedStrategyId: null, currentStep: 7 });
    render(<KavachAdjustmentRulesSection />);

    expect(screen.getByText("No live monitoring health for an unsaved strategy")).toBeInTheDocument();
    expect(screen.getByText(/Save the strategy first/)).toBeInTheDocument();
    expect(mocks.getKavachMonitoringHealth).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Refresh Kavach monitoring health" })).toBeDisabled();
  });

  it("treats temporary ids as unsaved and does not call the API", () => {
    useStrategyStore.getState().reset();
    useStrategyStore.setState({
      strategy: makeStrategy("temp-123"),
      savedStrategyId: null,
      currentStep: 7,
    });
    render(<KavachAdjustmentRulesSection strategyId="temp-123" />);

    expect(screen.getByText("No live monitoring health for an unsaved strategy")).toBeInTheDocument();
    expect(mocks.getKavachMonitoringHealth).not.toHaveBeenCalled();
  });
});
