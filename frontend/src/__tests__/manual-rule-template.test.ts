import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/api/external-sources", () => ({
  listRuleTemplates: vi.fn(),
  createRuleTemplate: vi.fn(),
  updateRuleTemplate: vi.fn(),
}));

import {
  createRuleTemplate,
  listRuleTemplates,
  updateRuleTemplate,
} from "@/api/external-sources";
import {
  drainPendingManualRuleTemplateSyncs,
  getPendingManualRuleTemplateSyncs,
  queueManualRuleTemplateSync,
  riskConfigFromManualStrategy,
  syncManualRuleTemplate,
} from "@/lib/manual-rule-template";
import { createDefaultStrategy } from "@/lib/strategy-defaults";

const listMock = vi.mocked(listRuleTemplates);
const createMock = vi.mocked(createRuleTemplate);
const updateMock = vi.mocked(updateRuleTemplate);

function withRisk() {
  const strategy = createDefaultStrategy();
  strategy.info.name = "Nifty Short Straddle";
  strategy.info.description = "Weekly short straddle";
  strategy.info.version = "1.2.0";
  strategy.stopLoss.enabled = true;
  strategy.stopLoss.value = 5000;
  strategy.stopLoss.trailingStop = 1000;
  strategy.exit.enabled = true;
  strategy.exit.value = 8000;
  strategy.position.maxLots = 5;
  strategy.position.multiplier = 2;
  strategy.portfolio.maxCapital = 200000;
  strategy.portfolio.maxPositions = 3;
  return strategy;
}

function template(overrides: Record<string, unknown> = {}) {
  return {
    id: "template-1",
    templateCode: "ALG-NIFTY-SHORT-001",
    name: "Nifty Short Straddle",
    description: "Weekly short straddle",
    creationMode: "MANUAL",
    sourceId: null,
    externalStrategyId: null,
    baseStrategyId: "strategy-9",
    baseStrategyVersion: "1.2.0",
    status: "DRAFT",
    configVersion: 1,
    riskConfig: {
      overallStopLoss: 5000,
      trailingStopLoss: 1000,
      overallTarget: 8000,
      maxLots: 5,
      quantityMultiplier: 2,
      maxCapital: 200000,
      maxOpenPositions: 3,
    },
    isActive: true,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
    ...overrides,
  } as any;
}

describe("manual strategy → rule template mapping (Sprint 23 Mode 2 alignment)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mirrors only unambiguous rupee/lot limits", () => {
    const config = riskConfigFromManualStrategy(withRisk());
    expect(config).toEqual({
      overallStopLoss: 5000,
      trailingStopLoss: 1000,
      overallTarget: 8000,
      maxLots: 5,
      quantityMultiplier: 2,
      maxCapital: 200000,
      maxOpenPositions: 3,
    });
  });

  it("returns null when no risk control is configured — no template is invented", () => {
    const strategy = createDefaultStrategy();
    strategy.position.maxLots = 10;
    expect(riskConfigFromManualStrategy(strategy)).toBeNull();
  });

  it("does not copy a disabled stop loss or target", () => {
    const strategy = withRisk();
    strategy.stopLoss.enabled = false;
    strategy.exit.enabled = false;
    strategy.portfolio.maxCapital = 50000;

    const config = riskConfigFromManualStrategy(strategy);
    expect(config).not.toBeNull();
    expect(config).not.toHaveProperty("overallStopLoss");
    expect(config).not.toHaveProperty("overallTarget");
    expect(config?.maxCapital).toBe(50000);
  });

  it("does not mirror non-currency stop/exit measures (ATR/gamma/premium/trailing/partial) into rupee limits", () => {
    const strategy = withRisk();
    strategy.stopLoss.type = "ATR";
    strategy.stopLoss.value = 60;
    strategy.stopLoss.trailingStop = 200;
    strategy.exit.type = "PREMIUM";
    strategy.exit.value = 50;

    const config = riskConfigFromManualStrategy(strategy);
    expect(config).not.toBeNull();
    expect(config).not.toHaveProperty("overallStopLoss");
    expect(config).not.toHaveProperty("trailingStopLoss");
    expect(config).not.toHaveProperty("overallTarget");
    expect(config?.maxCapital).toBe(200000);
    expect(config?.maxLots).toBe(5);

    const gamma = withRisk();
    gamma.stopLoss.type = "GAMMA";
    gamma.stopLoss.value = 0.06;
    gamma.exit.type = "PARTIAL";
    gamma.exit.value = 600;
    const gammaConfig = riskConfigFromManualStrategy(gamma);
    expect(gammaConfig).not.toHaveProperty("overallStopLoss");
    expect(gammaConfig).not.toHaveProperty("overallTarget");
  });

  it("mirrors COMBINED_PREMIUM/LEG_PREMIUM/PORTFOLIO stops and TARGET_POINTS/TARGET_PERCENT targets", () => {
    const strategy = withRisk();
    strategy.stopLoss.type = "LEG_PREMIUM";
    strategy.stopLoss.value = 450;
    strategy.exit.type = "TARGET_PERCENT";
    strategy.exit.value = 750;
    const config = riskConfigFromManualStrategy(strategy);
    expect(config).toMatchObject({ overallStopLoss: 450, overallTarget: 750 });
  });
});

describe("syncManualRuleTemplate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates the MANUAL template on first save", async () => {
    listMock.mockResolvedValueOnce([]);
    createMock.mockResolvedValueOnce(template());

    const result = await syncManualRuleTemplate("strategy-9", withRisk());

    expect(result).toMatchObject({ created: true, updated: false });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Nifty Short Straddle",
        creationMode: "MANUAL",
        baseStrategyId: "strategy-9",
        baseStrategyVersion: "1.2.0",
        status: "DRAFT",
        riskConfig: expect.objectContaining({ overallStopLoss: 5000 }),
      }),
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does nothing when the saved strategy matches the template", async () => {
    listMock.mockResolvedValueOnce([template()]);

    const result = await syncManualRuleTemplate("strategy-9", withRisk());

    expect(result).toMatchObject({ created: false, updated: false });
    expect(createMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("updates metadata without bumping the risk configuration when only the name/version changed", async () => {
    listMock.mockResolvedValueOnce([template()]);
    const strategy = withRisk();
    strategy.info.name = "Nifty Short Straddle v2";
    updateMock.mockResolvedValueOnce(template({ name: strategy.info.name }));

    const result = await syncManualRuleTemplate("strategy-9", strategy);

    expect(result).toMatchObject({ created: false, updated: true });
    const [, payload] = updateMock.mock.calls[0];
    expect(payload).toMatchObject({ name: "Nifty Short Straddle v2" });
    expect(payload).not.toHaveProperty("riskConfig");
  });

  it("sends the new risk configuration with a change note when a limit changed", async () => {
    listMock.mockResolvedValueOnce([template()]);
    const strategy = withRisk();
    strategy.stopLoss.value = 4000;
    updateMock.mockResolvedValueOnce(template({ configVersion: 2 }));

    const result = await syncManualRuleTemplate("strategy-9", strategy);

    expect(result).toMatchObject({ updated: true });
    const [, payload] = updateMock.mock.calls[0];
    expect(payload).toMatchObject({
      changeNote: "synced from manual builder save",
      riskConfig: expect.objectContaining({ overallStopLoss: 4000 }),
    });
  });

  it("skips the API entirely when the strategy has no risk control", async () => {
    const result = await syncManualRuleTemplate("strategy-9", createDefaultStrategy());

    expect(result).toBeNull();
    expect(listMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("queues a failed mirror and drains it on retry (audit residual fix)", async () => {
    localStorage.clear();
    const strategy = withRisk();
    expect(queueManualRuleTemplateSync("strategy-9", strategy)).toBe(true);
    expect(getPendingManualRuleTemplateSyncs()).toHaveLength(1);

    listMock.mockResolvedValueOnce([]);
    createMock.mockResolvedValueOnce(template());
    const result = await drainPendingManualRuleTemplateSyncs();
    expect(result).toMatchObject({ processed: 1, synced: 1, remaining: 0 });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ baseStrategyId: "strategy-9", creationMode: "MANUAL" }),
    );
    expect(getPendingManualRuleTemplateSyncs()).toHaveLength(0);
  });

  it("keeps a failed queued mirror for a later retry", async () => {
    localStorage.clear();
    queueManualRuleTemplateSync("strategy-9", withRisk());
    listMock.mockRejectedValueOnce(new Error("network down"));
    const result = await drainPendingManualRuleTemplateSyncs();
    expect(result).toMatchObject({ processed: 1, synced: 0, remaining: 1 });
    expect(result.errors[0]).toMatch(/network down/);
    expect(getPendingManualRuleTemplateSyncs()).toHaveLength(1);
    localStorage.clear();
  });
});
